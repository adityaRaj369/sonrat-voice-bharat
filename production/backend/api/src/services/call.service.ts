import { getConfig } from "@sonrat/config";
import { db, type Prisma } from "@sonrat/database";
import {
  agentPurposeFromConfig,
  ConflictError,
  isInboundAgentPurpose,
  normalizePhone,
  NotFoundError,
  ValidationError,
} from "@sonrat/shared";
import { createMockTelephony } from "../integrations/telephony/mock.js";
import { enqueueJob, QUEUE_NAMES } from "../lib/queue.js";
import { cursorWhere, paginateByCreatedAt } from "../lib/pagination.js";
import { AdmissionControlService } from "./admission-control.service.js";
import { CallStateService } from "./call-state.service.js";
import { VoiceLinkCallingService } from "./voicelink-calling.service.js";
import { VoiceLinkService } from "./voicelink.service.js";
import { getOrganizationTelephonyProvider } from "./telephony-provider.service.js";

const detailedCallInclude = {
  contact: true,
  agent: true,
  agentVersion: true,
  campaign: true,
  phoneNumber: true,
  conversation: { include: { transcripts: true } },
  outcomeRecord: true,
  toolExecutions: { orderBy: { startedAt: "asc" as const } },
} satisfies Prisma.CallInclude;

export type DetailedCall = Prisma.CallGetPayload<{
  include: typeof detailedCallInclude;
}>;

export class CallService {
  constructor(
    private readonly callState = new CallStateService(),
    private readonly admission = new AdmissionControlService(),
  ) {}

  private async releaseAdmissionAfterFailure(
    organizationId: string,
    lease: unknown,
    callId?: string,
  ) {
    if (callId) {
      try {
        await this.callState.transition({
          organizationId,
          callId,
          to: "FAILED",
          reason: "call_setup_failed",
          actor: "call.service",
        });
      } catch {
        // The provider may already have terminally transitioned the call.
      }
    }
    await this.admission.releaseCallLease(organizationId, { admission: lease });
  }

  async initiateVoiceLinkTest(input: {
    organizationId: string;
    destination: string;
    confirmConsent: boolean;
    idempotencyKey: string;
  }) {
    const config = getConfig();
    const organizationProvider = await getOrganizationTelephonyProvider(
      input.organizationId,
    );
    if (
      !config.VOICELINK_CALLING_ENABLED ||
      organizationProvider !== "voicelink" ||
      config.MOCK_TELEPHONY
    )
      throw new ConflictError("Real VoiceLink calling is not ready");
    const readiness = await new VoiceLinkService().readiness(
      input.organizationId,
    );
    if (!readiness.ready)
      throw new ConflictError(
        "Complete VoiceLink calling setup before placing a test call",
      );
    if (!input.confirmConsent)
      throw new ValidationError(
        "Confirm that the test phone owner consented to this call",
      );
    const destination = normalizePhone(input.destination).e164;
    if (!destination)
      throw new ValidationError("Enter a valid Indian mobile number");
    const phone = await db.phoneNumber.findFirst({
      where: {
        organizationId: input.organizationId,
        provider: "voicelink",
        isActive: true,
      },
      include: {
        inboundAgent: { select: { id: true, activeVersionId: true } },
      },
      orderBy: { updatedAt: "desc" },
    });
    if (!phone?.inboundAgent?.activeVersionId)
      throw new ConflictError(
        "Connect a published AI assistant before testing calls",
      );
    const contact = await db.contact.upsert({
      where: {
        organizationId_normalizedPhone: {
          organizationId: input.organizationId,
          normalizedPhone: destination,
        },
      },
      create: {
        organizationId: input.organizationId,
        name: "Calling setup test",
        rawPhone: input.destination,
        normalizedPhone: destination,
        countryCode: "IN",
        source: "voicelink_setup_test",
        customFields: { consentConfirmedForSetupTest: true },
      },
      update: {},
    });
    if (contact.callability !== "callable")
      throw new ConflictError(
        `This phone number is ${contact.callability.replaceAll("_", " ")}`,
      );
    const existing = await db.call.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: input.organizationId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      select: { id: true },
    });
    if (existing) return this.get(input.organizationId, existing.id);
    const admission = await this.admission.admitCall({
      organizationId: input.organizationId,
      direction: "OUTBOUND",
    });
    let callId: string | undefined;
    try {
      const call = await db.call.upsert({
        where: {
          organizationId_idempotencyKey: {
            organizationId: input.organizationId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        create: {
          organizationId: input.organizationId,
          contactId: contact.id,
          agentId: phone.inboundAgent.id,
          agentVersionId: phone.inboundAgent.activeVersionId,
          phoneNumberId: phone.id,
          provider: "voicelink",
          direction: "OUTBOUND",
          status: "QUEUED",
          idempotencyKey: input.idempotencyKey,
          metadata: {
            setupTest: true,
            consentConfirmed: true,
            admission: admission.lease,
          },
        },
        update: {},
      });
      callId = call.id;
      if (call.status === "QUEUED")
        await this.callState.transition({
          organizationId: input.organizationId,
          callId: call.id,
          to: "INITIATING",
          actor: "calling.setup.test",
        });
      if (["QUEUED", "INITIATING"].includes(call.status))
        await new VoiceLinkCallingService().dial(input.organizationId, call.id);
      return this.get(input.organizationId, call.id);
    } catch (error) {
      await this.releaseAdmissionAfterFailure(
        input.organizationId,
        admission.lease,
        callId,
      );
      throw error;
    }
  }

  async list(
    organizationId: string,
    opts: {
      cursor?: string;
      limit: number;
      campaignId?: string;
      status?: string;
      agentId?: string;
      direction?: string;
      search?: string;
    },
  ) {
    const baseWhere: Prisma.CallWhereInput = {
      organizationId,
      ...(opts.campaignId ? { campaignId: opts.campaignId } : {}),
      ...(opts.status ? { status: opts.status as never } : {}),
      ...(opts.agentId ? { agentId: opts.agentId } : {}),
      ...(opts.direction ? { direction: opts.direction as never } : {}),
      ...(opts.search
        ? {
            OR: [
              {
                contact: {
                  name: { contains: opts.search, mode: "insensitive" },
                },
              },
              { contact: { normalizedPhone: { contains: opts.search } } },
              { contact: { rawPhone: { contains: opts.search } } },
              {
                agent: { name: { contains: opts.search, mode: "insensitive" } },
              },
              {
                campaign: {
                  name: { contains: opts.search, mode: "insensitive" },
                },
              },
              ...(/^[0-9a-f-]{36}$/i.test(opts.search)
                ? [{ id: { equals: opts.search } }]
                : []),
              ...([
                "INTERESTED",
                "NOT_INTERESTED",
                "CALLBACK_REQUESTED",
                "APPOINTMENT_BOOKED",
                "CONVERTED",
                "NO_ANSWER",
                "BUSY",
                "WRONG_NUMBER",
                "FAILED",
              ].includes(opts.search.toUpperCase().replaceAll(" ", "_"))
                ? [
                    {
                      outcome: {
                        equals: opts.search
                          .toUpperCase()
                          .replaceAll(" ", "_") as never,
                      },
                    },
                  ]
                : []),
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      db.call.findMany({
        where: { ...baseWhere, ...(cursorWhere(opts.cursor) ?? {}) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: opts.limit + 1,
        include: {
          contact: { select: { id: true, name: true, normalizedPhone: true } },
          agent: { select: { id: true, name: true } },
          campaign: { select: { id: true, name: true } },
          phoneNumber: { select: { e164: true } },
        },
      }),
      db.call.count({ where: baseWhere }),
    ]);
    return { ...paginateByCreatedAt(rows, opts.limit), total };
  }

  async get(organizationId: string, callId: string): Promise<DetailedCall> {
    const call = await db.call.findFirst({
      where: { id: callId, organizationId },
      include: detailedCallInclude,
    });
    if (!call) throw new NotFoundError("Call");
    return call;
  }

  async events(organizationId: string, callId: string) {
    await this.get(organizationId, callId);
    return db.callEvent.findMany({
      where: { callId, organizationId },
      orderBy: { createdAt: "asc" },
    });
  }

  async transcript(organizationId: string, callId: string) {
    const call = await this.get(organizationId, callId);
    if (!call.conversation) {
      return { messages: [], transcripts: [] };
    }
    const messages = await db.conversationMessage.findMany({
      where: { conversationId: call.conversation.id },
      orderBy: { createdAt: "asc" },
    });
    return {
      messages,
      transcripts: call.conversation.transcripts,
    };
  }

  /**
   * Create outbound call record and place via telephony provider (worker path also uses this).
   */
  async initiateOutbound(input: {
    organizationId: string;
    campaignId: string;
    contactId: string;
    agentId: string;
    agentVersionId: string;
    phoneNumberId?: string | null;
    idempotencyKey?: string;
    concurrencyLimit?: number;
  }) {
    const organizationProvider = await getOrganizationTelephonyProvider(
      input.organizationId,
    );

    const contact = await db.contact.findFirst({
      where: {
        id: input.contactId,
        organizationId: input.organizationId,
        deletedAt: null,
      },
    });
    if (!contact?.normalizedPhone) {
      throw new ValidationError("Contact has no valid phone");
    }
    if (contact.callability !== "callable") {
      throw new ValidationError(
        `Contact is not callable (${contact.callability})`,
      );
    }

    const phone = input.phoneNumberId
      ? await db.phoneNumber.findFirst({
          where: {
            id: input.phoneNumberId,
            organizationId: input.organizationId,
          },
        })
      : await db.phoneNumber.findFirst({
          where: {
            organizationId: input.organizationId,
            isActive: true,
            ...(organizationProvider === "voicelink"
              ? { provider: "voicelink" }
              : {}),
          },
        });

    if (!phone) {
      throw new ValidationError("No active phone number configured");
    }

    const config = getConfig();
    const provider = organizationProvider;
    if (
      provider === "voicelink" &&
      (phone.provider !== "voicelink" || !phone.isActive)
    )
      throw new ValidationError(
        "Select an activated VoiceLink number after completing calling setup",
      );

    if (input.idempotencyKey) {
      const existing = await db.call.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: input.organizationId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (existing) return this.get(input.organizationId, existing.id);
    }
    const admission = await this.admission.admitCall({
      organizationId: input.organizationId,
      direction: "OUTBOUND",
      campaignId: input.campaignId,
      campaignConcurrencyLimit: input.concurrencyLimit,
    });
    let callId: string | undefined;
    try {
      const call = await db.call.create({
        data: {
          organizationId: input.organizationId,
          campaignId: input.campaignId,
          contactId: input.contactId,
          agentId: input.agentId,
          agentVersionId: input.agentVersionId,
          phoneNumberId: phone.id,
          provider,
          direction: "OUTBOUND",
          status: "QUEUED",
          idempotencyKey: input.idempotencyKey,
          metadata: { admission: admission.lease },
        },
      });
      callId = call.id;

      await this.callState.transition({
        organizationId: input.organizationId,
        callId: call.id,
        to: "INITIATING",
        actor: "call.service",
      });

      if (provider === "voicelink") {
        await new VoiceLinkCallingService().dial(input.organizationId, call.id);
        return this.get(input.organizationId, call.id);
      }
      if (provider !== "mock")
        throw new ConflictError(
          "VoiceLink is the only production telephony provider",
        );
      const telephony = createMockTelephony();
      const result = await telephony.placeOutboundCall({
        from: phone.e164,
        to: contact.normalizedPhone,
        statusCallbackUrl: `${config.API_BASE_URL}/internal/mock/call-status?callId=${encodeURIComponent(call.id)}`,
      });

      await db.call.update({
        where: { id: call.id },
        data: { providerCallId: result.providerCallId },
      });

      await this.callState.transition({
        organizationId: input.organizationId,
        callId: call.id,
        to: "RINGING",
        actor: "telephony",
        payload: { providerCallId: result.providerCallId },
      });

      await enqueueJob(QUEUE_NAMES.OUTBOUND_CALLS, "monitor-call", {
        organizationId: input.organizationId,
        callId: call.id,
        providerCallId: result.providerCallId,
      });

      return this.get(input.organizationId, call.id);
    } catch (error) {
      await this.releaseAdmissionAfterFailure(
        input.organizationId,
        admission.lease,
        callId,
      );
      throw error;
    }
  }

  async initiateSupportCallback(input: {
    organizationId: string;
    contactId: string;
    agentId: string;
    agentVersionId: string;
    supportTicketId: string;
    phoneNumberId?: string | null;
    idempotencyKey?: string;
  }) {
    const organizationProvider = await getOrganizationTelephonyProvider(
      input.organizationId,
    );

    const contact = await db.contact.findFirst({
      where: {
        id: input.contactId,
        organizationId: input.organizationId,
        deletedAt: null,
      },
    });
    if (!contact?.normalizedPhone) {
      throw new ValidationError("Customer has no valid phone number");
    }
    if (contact.callability !== "callable") {
      throw new ValidationError(
        `Customer is not callable (${contact.callability})`,
      );
    }

    const agentVersion = await db.agentVersion.findFirst({
      where: {
        id: input.agentVersionId,
        organizationId: input.organizationId,
        agentId: input.agentId,
      },
    });
    if (!agentVersion)
      throw new ValidationError("Support agent version is missing");
    const purpose = agentPurposeFromConfig(agentVersion.config);
    if (!purpose || !isInboundAgentPurpose(purpose)) {
      throw new ValidationError(
        "Support callbacks require a Customer Support, Orders, or Customer Service agent",
      );
    }

    const phone = input.phoneNumberId
      ? await db.phoneNumber.findFirst({
          where: {
            id: input.phoneNumberId,
            organizationId: input.organizationId,
          },
        })
      : await db.phoneNumber.findFirst({
          where: {
            organizationId: input.organizationId,
            isActive: true,
            ...(organizationProvider === "voicelink"
              ? { provider: "voicelink" }
              : {}),
          },
        });
    if (!phone) throw new ValidationError("No active phone number configured");

    const config = getConfig();
    const provider = organizationProvider;
    if (
      provider === "voicelink" &&
      (phone.provider !== "voicelink" || !phone.isActive)
    )
      throw new ValidationError(
        "Select an activated VoiceLink number after completing calling setup",
      );
    if (input.idempotencyKey) {
      const existing = await db.call.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: input.organizationId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (existing) return this.get(input.organizationId, existing.id);
    }
    const admission = await this.admission.admitCall({
      organizationId: input.organizationId,
      direction: "OUTBOUND",
    });
    let callId: string | undefined;
    try {
      const call = await db.call.create({
        data: {
          organizationId: input.organizationId,
          contactId: input.contactId,
          agentId: input.agentId,
          agentVersionId: input.agentVersionId,
          phoneNumberId: phone.id,
          provider,
          direction: "OUTBOUND",
          status: "QUEUED",
          idempotencyKey: input.idempotencyKey,
          metadata: {
            supportTicketId: input.supportTicketId,
            supportCallback: true,
            admission: admission.lease,
          },
        },
      });
      callId = call.id;

      await this.callState.transition({
        organizationId: input.organizationId,
        callId: call.id,
        to: "INITIATING",
        actor: "support.service",
      });

      if (provider === "voicelink") {
        await new VoiceLinkCallingService().dial(input.organizationId, call.id);
        return this.get(input.organizationId, call.id);
      }
      if (provider !== "mock")
        throw new ConflictError(
          "VoiceLink is the only production telephony provider",
        );
      const telephony = createMockTelephony();
      const result = await telephony.placeOutboundCall({
        from: phone.e164,
        to: contact.normalizedPhone,
        statusCallbackUrl: `${config.API_BASE_URL}/internal/mock/call-status?callId=${encodeURIComponent(call.id)}`,
        timeoutSeconds: 180,
      });

      await db.call.update({
        where: { id: call.id },
        data: { providerCallId: result.providerCallId },
      });

      await this.callState.transition({
        organizationId: input.organizationId,
        callId: call.id,
        to: "RINGING",
        actor: "telephony",
        payload: {
          providerCallId: result.providerCallId,
          supportTicketId: input.supportTicketId,
        },
      });

      return this.get(input.organizationId, call.id);
    } catch (error) {
      await this.releaseAdmissionAfterFailure(
        input.organizationId,
        admission.lease,
        callId,
      );
      throw error;
    }
  }

  async getRecording(organizationId: string, callId: string) {
    const call = await this.get(organizationId, callId);
    let recording = await db.callRecording.findFirst({
      where: { organizationId, callId },
      orderBy: { createdAt: "desc" },
    });

    const ref = call.recordingReference;
    if (!recording && ref && /^https?:\/\//i.test(ref)) {
      try {
        const res = await fetch(ref);
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          const contentType = res.headers.get("content-type") || "audio/mpeg";
          const objectKey = `recordings/${organizationId}/${callId}`;
          const { getStorage } = await import("../lib/storage.js");
          const storage = getStorage();
          await storage.putObject({ key: objectKey, body: buf, contentType });
          recording = await db.callRecording.create({
            data: {
              organizationId,
              callId,
              objectKey,
              contentType,
              durationSeconds: call.durationSeconds,
            },
          });
          await db.call.update({
            where: { id: callId },
            data: { recordingReference: objectKey },
          });
        }
      } catch {
        // ignore ingest failure
      }
    }

    if (
      !recording &&
      call.recordingReference &&
      !/^https?:\/\//i.test(call.recordingReference)
    ) {
      recording = {
        id: call.id,
        organizationId,
        callId,
        objectKey: call.recordingReference,
        durationSeconds: call.durationSeconds,
        contentType: "audio/mpeg",
        retentionUntil: null,
        createdAt: call.createdAt,
      };
    }

    if (!recording) return null;

    const { getStorage } = await import("../lib/storage.js");
    const storage = getStorage();
    const exists = await storage.exists(recording.objectKey);
    if (!exists) return null;

    return {
      id: recording.id,
      callId,
      objectKey: recording.objectKey,
      contentType: recording.contentType,
      durationSeconds: recording.durationSeconds,
      streamPath: `/api/v1/calls/${callId}/recording/stream`,
    };
  }

  async streamRecording(organizationId: string, callId: string) {
    const meta = await this.getRecording(organizationId, callId);
    if (!meta) throw new NotFoundError("Recording");
    const { getStorage } = await import("../lib/storage.js");
    const storage = getStorage();
    return storage.getObject(meta.objectKey);
  }

  async saveServerRecording(input: {
    organizationId: string;
    callId: string;
    body: Buffer;
    contentType: string;
    durationSeconds?: number | null;
  }) {
    await this.get(input.organizationId, input.callId);
    const objectKey = `recordings/${input.organizationId}/${input.callId}/server-${Date.now()}.wav`;
    const { getStorage } = await import("../lib/storage.js");
    const storage = getStorage();
    await storage.putObject({
      key: objectKey,
      body: input.body,
      contentType: input.contentType,
      metadata: { source: "voice-runtime" },
    });

    const recording = await db.callRecording.create({
      data: {
        organizationId: input.organizationId,
        callId: input.callId,
        objectKey,
        contentType: input.contentType,
        durationSeconds: input.durationSeconds ?? undefined,
      },
    });

    await db.call.update({
      where: { id: input.callId },
      data: { recordingReference: objectKey },
    });

    return recording;
  }
}
