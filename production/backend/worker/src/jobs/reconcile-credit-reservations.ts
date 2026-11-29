import { getConfig } from "@sonrat/config";
import type { JobHandler } from "./types.js";

export const reconcileCreditReservations: JobHandler<{ limit?: number }> = async (
  job,
  ctx,
) => {
  const config = getConfig();
  const token = config.INTERNAL_SERVICE_TOKEN ?? config.AUTH_SECRET;
  const response = await fetch(
    `${ctx.apiBaseUrl.replace(/\/$/, "")}/internal/voice/credits/reconcile`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ limit: Math.min(500, Math.max(1, job.data.limit ?? 100)) }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Credit reservation reconciliation failed (${response.status}): ${detail}`);
  }
  return response.json();
};
