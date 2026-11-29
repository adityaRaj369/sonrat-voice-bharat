import { z } from "zod";
import { db, Prisma } from "@sonrat/database";
import { getConfig } from "@sonrat/config";
import { ConflictError, NotFoundError } from "@sonrat/shared";
import { VoiceLinkService, getVoiceLinkClient } from "./voicelink.service.js";
import {
  AdmissionControlService,
  type CallAdmissionLease,
} from "./admission-control.service.js";

export class VoiceLinkCallingService {
  constructor(private readonly admission = new AdmissionControlService()) {}

  async dial(organizationId: string, callId: string) {
    if (!getConfig().VOICELINK_CALLING_ENABLED)
      throw new ConflictError("VoiceLink calling is not enabled");
    const call = await db.call.findFirst({
      where: { id: callId, organizationId, provider: "voicelink" },
      include: {
        phoneNumber: true,
        contact: true,
        campaign: true,
        agentVersion: true,
      },
    });
    if (!call) throw new NotFoundError("Call");
    const service = new VoiceLinkService();
    const account = await service.account(organizationId);
    const activation = z
      .object({
        voiceLinkDidId: z.coerce.number().int().positive(),
        voiceLinkBotId: z.coerce.number().int().positive(),
      })
      .safeParse(call.phoneNumber?.metadata);
    if (
      !account.kycComplete ||
      account.state !== "ACTIVE" ||
      !call.phoneNumber?.isActive ||
      call.phoneNumber.provider !== "voicelink" ||
      call.phoneNumber.organizationId !== organizationId ||
      !activation.success ||
      !call.contact?.normalizedPhone ||
      call.contact.callability !== "callable"
    )
      throw new ConflictError(
        "Complete calling setup and check customer callability before dialing",
      );
    if (call.campaign && call.campaign.status !== "RUNNING")
      throw new ConflictError("Campaign is not running");
    // Claim is durable before submitting the lead. Queue acceptance is never treated as ringing.
    return service.operation(
      organizationId,
      "DIAL",
      `dial:${callId}`,
      async () => {
        const current = await db.call.findFirst({
          where: { id: callId, organizationId },
          select: { status: true, metadata: true },
        });
        if (!current || !["QUEUED", "INITIATING"].includes(current.status))
          throw new ConflictError("Call is already in progress or ended");
        const metadata =
          current.metadata && typeof current.metadata === "object"
            ? (current.metadata as Record<string, unknown>)
            : {};
        let lease =
          (metadata.admission as CallAdmissionLease | undefined) ?? null;
        let acquiredHere = false;
        if (!lease?.organizationToken) {
          const admitted = await this.admission.admitCall({
            organizationId,
            direction: "OUTBOUND",
            campaignId: call.campaignId ?? undefined,
          campaignConcurrencyLimit: call.campaign?.concurrencyLimit ?? undefined,
          });
          lease = admitted.lease;
          acquiredHere = true;
          await db.call.update({
            where: { id: callId },
            data: {
              metadata: {
                ...metadata,
                admission: lease,
              } as Prisma.InputJsonObject,
            },
          });
        }
        // Repair a stale tunnel/bot route before submitting the lead. The
        // fingerprint fast-path makes this a no-op when the route is current.
        if (typeof service.syncActiveNumberEndpoints === "function")
          await service.syncActiveNumberEndpoints(organizationId);
        let result: { outbound_queue_id?: string | number };
        try {
          result = z
            .object({
              outbound_queue_id: z.union([z.string(), z.number()]).optional(),
            })
            .parse(
              await (
                await getVoiceLinkClient(organizationId)
              ).addLead(
                call.phoneNumber!.e164,
                call.contact!.normalizedPhone!,
                {
                  callId,
                  organizationId,
                  language:
                    (
                      call.agentVersion?.config as
                        { languages?: { defaultLanguage?: string } } | undefined
                    )?.languages?.defaultLanguage || "en",
                },
              ),
            );
        } catch (error) {
          if (acquiredHere && lease) {
            await this.admission.releaseCallLease(organizationId, {
              admission: lease,
            });
            await db.call.update({
              where: { id: callId },
              data: { metadata: metadata as Prisma.InputJsonObject },
            });
          }
          throw error;
        }
        await db.callEvent.create({
          data: {
            organizationId,
            callId,
            type: "voicelink.queued",
            payload: { queueId: result.outbound_queue_id ?? null },
          },
        });
        return {
          callId,
          queued: true,
          queueId: result.outbound_queue_id ?? null,
        };
      },
    );
  }
}
