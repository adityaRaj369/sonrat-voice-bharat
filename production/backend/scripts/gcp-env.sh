#!/usr/bin/env bash
set -Eeuo pipefail

# Cost-safe Sonrat Cloud Run environment controls.
# Usage: ./scripts/gcp-env.sh status qa|prod|both
#        ./scripts/gcp-env.sh down qa|prod|both
#        ALLOW_GCP_RESTART=YES ./scripts/gcp-env.sh up qa|prod|both

QA_PROJECT="${QA_PROJECT:-sonrat-qa}"
PROD_PROJECT="${PROD_PROJECT:-sonrat-prod}"
REGION="${GCP_REGION:-asia-south1}"
QA_SERVICES=(sonrat-api sonrat-worker sonrat-voice-runtime sonrat-web)
PROD_SERVICES=(sonrat-api sonrat-worker sonrat-voice-runtime sonrat-web)

die() { echo "ERROR: $*" >&2; exit 1; }
command -v gcloud >/dev/null || die "Install gcloud CLI first."

case "${1:-}" in
  up|down|status) ACTION="$1" ;;
  *) echo "Usage: $0 {status|up|down} {qa|prod|both}"; exit 2 ;;
esac
case "${2:-}" in
  qa) ENVS=(qa) ;;
  prod|production) ENVS=(prod) ;;
  both) ENVS=(qa prod) ;;
  *) echo "Choose qa, prod, or both."; exit 2 ;;
esac

confirm_prod() {
  [[ "$ACTION" == down && " $* " == *" prod "* ]] || return 0
  read -r -p "This will stop production services. Type STOP-PRODUCTION: " answer
  [[ "$answer" == STOP-PRODUCTION ]] || die "Production shutdown cancelled."
}

confirm_restart() {
  [[ "$ACTION" == up ]] || return 0
  [[ "${ALLOW_GCP_RESTART:-}" == "YES" ]] || die \
    "Restart blocked. Relink billing, create spend caps, complete the checklist in docs/GCP_COST_CONTROL_AND_RECOVERY.md, then rerun with ALLOW_GCP_RESTART=YES."
}

scaling_for() {
  local env="$1" service="$2"
  if [[ "$env" == qa ]]; then
    case "$service" in
      sonrat-api) echo "0 3" ;;
      sonrat-worker) echo "1 1" ;;
      sonrat-voice-runtime) echo "0 3" ;;
      sonrat-web) echo "0 3" ;;
    esac
  else
    case "$service" in
      sonrat-api) echo "0 15" ;;
      sonrat-worker) echo "1 3" ;;
      sonrat-voice-runtime) echo "1 10" ;;
      sonrat-web) echo "0 20" ;;
    esac
  fi
}

run_env() {
  local env="$1" project
  local -a services
  if [[ "$env" == qa ]]; then project="$QA_PROJECT"; services=("${QA_SERVICES[@]}");
  else project="$PROD_PROJECT"; services=("${PROD_SERVICES[@]}"); fi

  echo "== $ACTION $env ($project) =="
  gcloud config set project "$project" >/dev/null

  if [[ "$ACTION" == status ]]; then
    gcloud billing projects describe "$project" \
      --format='table(projectId,billingEnabled,billingAccountName)' || true
    gcloud run services list --region "$REGION" \
      --format='table(metadata.name,status.url,metadata.annotations.run.googleapis.com/minScale,spec.template.metadata.annotations.autoscaling.knative.dev/minScale,spec.template.metadata.annotations.autoscaling.knative.dev/maxScale)' || true
  elif [[ "$ACTION" == up ]]; then
    for service in "${services[@]}"; do
      if gcloud run services describe "$service" --region "$REGION" --quiet >/dev/null 2>&1; then
        read -r min max < <(scaling_for "$env" "$service")
        echo "Restoring cost-safe scaling: $service min=$min max=$max"
        gcloud run services update "$service" --region "$REGION" \
          --min "$min" --max "$max" --quiet
      else
        echo "Skipping missing Cloud Run service: $service"
      fi
    done
    echo "Environment started. Deploy/release the selected revision separately."
  else
    echo "Scaling Cloud Run services to zero: $env"
    for service in "${services[@]}"; do
      if gcloud run services describe "$service" --region "$REGION" --quiet >/dev/null 2>&1; then
        gcloud run services update "$service" --region "$REGION" --min 0 --max 0 --quiet
      else
        echo "Skipping missing Cloud Run service: $service"
      fi
    done
    echo "External Neon and Upstash services are not changed automatically."
  fi
}

confirm_restart
confirm_prod "${ENVS[@]}"
for env in "${ENVS[@]}"; do run_env "$env"; done
echo "Done. Verify Billing > Reports; storage, backups, logs, and registry may still incur small charges."
