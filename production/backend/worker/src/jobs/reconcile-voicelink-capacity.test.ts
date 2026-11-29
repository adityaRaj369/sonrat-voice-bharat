import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@sonrat/config", () => ({
  getConfig: () => ({
    INTERNAL_SERVICE_TOKEN: "internal-service-token-12345678901234567890",
    AUTH_SECRET: "fallback-secret",
    VOICELINK_AUTO_REPAIR_CAPACITY_DRIFT: false,
  }),
}));

import { reconcileVoiceLinkCapacity } from "./reconcile-voicelink-capacity.js";

describe("VoiceLink capacity reconciliation job", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("calls the internal reconciler with a bounded batch and stable cycle key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ checked: 2, drifted: 0 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await reconcileVoiceLinkCapacity(
      {
        id: "voicelink-capacity-123",
        name: "reconcile_voicelink_capacity",
        data: { limit: 999 },
        attemptsMade: 0,
        opts: {},
      },
      {
        apiBaseUrl: "https://api.example.test/",
      } as never,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.test/internal/voice/voicelink/reconcile-capacity",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization:
            "Bearer internal-service-token-12345678901234567890",
        }),
        body: JSON.stringify({
          limit: 500,
          repair: false,
          cycleKey: "voicelink-capacity-123",
        }),
      }),
    );
  });

  it("fails loudly when the internal API rejects reconciliation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 })),
    );
    await expect(
      reconcileVoiceLinkCapacity(
        {
          id: "voicelink-capacity-124",
          name: "reconcile_voicelink_capacity",
          data: {},
          attemptsMade: 0,
          opts: {},
        },
        { apiBaseUrl: "https://api.example.test" } as never,
      ),
    ).rejects.toThrow("reconciliation failed (403)");
  });
});
