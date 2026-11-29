import { getConfig } from "@sonrat/config";
import type { JobHandler } from "./types.js";

export interface ReconcileVoiceLinkCapacityData {
  limit?: number;
}

export const reconcileVoiceLinkCapacity: JobHandler<
  ReconcileVoiceLinkCapacityData
> = async (job, ctx) => {
  const config = getConfig();
  const token = config.INTERNAL_SERVICE_TOKEN ?? config.AUTH_SECRET;
  const response = await fetch(
    `${ctx.apiBaseUrl.replace(/\/$/, "")}/internal/voice/voicelink/reconcile-capacity`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        limit: Math.min(500, Math.max(1, job.data.limit ?? 100)),
        repair: config.VOICELINK_AUTO_REPAIR_CAPACITY_DRIFT,
        cycleKey: job.id,
      }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(
      `VoiceLink capacity reconciliation failed (${response.status}): ${detail}`,
    );
  }
  return response.json();
};
