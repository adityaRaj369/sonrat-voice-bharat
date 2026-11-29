#!/usr/bin/env bash
set -euo pipefail

# Run on the EC2 host with the backup directory printed by the deploy workflow.
repo=/home/ubuntu/sonratdashboard
cd "$repo"
exec 9> "$repo/.deploy.lock"
flock -w 600 9

if [ "$#" -ne 1 ]; then
  echo "Usage: bash scripts/rollback-release.sh /home/ubuntu/sonratdashboard/.deploy-rollback.XXXXXX" >&2
  exit 2
fi
backup=$(readlink -f -- "$1")
case "$backup" in
  "$repo"/.deploy-rollback.*) ;;
  *) echo "Rollback backup is outside the expected directory" >&2; exit 2 ;;
esac
for file in commit image-tag env; do
  if [ ! -f "$backup/$file" ]; then
    echo "Rollback backup is missing $file" >&2
    exit 2
  fi
done
previous_commit=$(cat "$backup/commit")
previous_tag=$(cat "$backup/image-tag")
if [ -z "$previous_commit" ] || [ -z "$previous_tag" ]; then
  echo "Rollback backup has invalid release identifiers" >&2
  exit 2
fi
git cat-file -e "$previous_commit^{commit}"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "EC2 checkout has uncommitted changes; inspect them before rollback" >&2
  exit 2
fi

if docker compose version >/dev/null 2>&1; then
  compose=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  compose=(docker-compose)
else
  echo "Docker Compose is unavailable" >&2
  exit 2
fi

for service in api worker voice-runtime web; do
  docker image inspect "ghcr.io/adityaraj369/sonratdashboard-$service:$previous_tag" >/dev/null
done

git reset --hard "$previous_commit"
cp "$backup/env" .env
chmod 600 .env
export IMAGE_TAG="$previous_tag"
"${compose[@]}" up -d --force-recreate api worker voice-runtime web

for endpoint in http://127.0.0.1:4000/ready http://127.0.0.1:4100/health http://127.0.0.1:3000; do
  ready=false
  for attempt in $(seq 1 30); do
    if curl --fail --silent "$endpoint" >/dev/null; then
      ready=true
      break
    fi
    sleep 2
  done
  if [ "$ready" != true ]; then
    echo "Rollback container failed health check: $endpoint" >&2
    "${compose[@]}" ps
    exit 1
  fi
done
worker=$("${compose[@]}" ps -q worker)
if [ -z "$worker" ] || [ "$(docker inspect --format='{{.State.Running}}' "$worker")" != true ]; then
  echo "Rollback worker is not running" >&2
  exit 1
fi
echo "Previous application release restored: $previous_tag"
