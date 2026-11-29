import { z } from "zod";
import { ConfigurationError, ProviderError, ValidationError } from "../errors/index.js";

const envelope = z.object({ status: z.boolean(), data: z.unknown().optional() });
const positiveId = z.number().int().positive();
export const voiceLinkKycDetailsSchema = z
  .object({
    account_type: z.enum(["individual", "business"]),
    business_name: z.string().trim().min(1).max(200).optional(),
    full_name: z.string().trim().min(1).max(200),
    phone: z.string().regex(/^(?:\+91|91)?[6-9]\d{9}$/),
    billing_address: z.string().trim().min(5).max(1000),
    state: z.string().max(100).optional(),
    city: z.string().max(100).optional(),
    pincode: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    term_and_condition: z.literal(true),
  })
  .superRefine((value, ctx) => {
    if (value.account_type === "business" && !value.business_name)
      ctx.addIssue({
        code: "custom",
        path: ["business_name"],
        message: "Business name is required",
      });
  });

export interface VoiceLinkOptions {
  accessToken?: string;
  username?: string;
  password?: string;
  timeoutMs?: number;
  baseUrl?: string;
  fetch?: typeof fetch;
}

/** Server-only transport. Never retries mutations: a timeout may follow a successful purchase or call. */
export class VoiceLinkClient {
  private token?: string;
  private loginPromise?: Promise<string>;
  private readonly transport: typeof fetch;
  private readonly timeoutMs: number;
  private readonly base: string;

  private async wait(ms: number) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  constructor(private readonly options: VoiceLinkOptions) {
    this.token = options.accessToken;
    this.transport = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.base = (options.baseUrl ?? "https://app.voicelink.co.in/api/v1").replace(/\/$/, "");
  }

  private async tokenValue(): Promise<string> {
    if (this.token) return this.token;
    if (!this.options.username || !this.options.password)
      throw new ConfigurationError("VoiceLink server credentials are not configured");
    this.loginPromise ??= this.send(
      "POST",
      "/auth/login",
      {
        username: this.options.username,
        password: this.options.password,
      },
      undefined,
      false,
    )
      .then((data) => {
        this.token = z
          .object({ access_token: z.string().min(1) })
          .parse(data).access_token;
        return this.token;
      })
      .finally(() => {
        this.loginPromise = undefined;
      });
    return this.loginPromise;
  }

  private async send(
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: object | FormData,
    query?: Record<string, string | number>,
    authenticated = true,
    reauthenticated = false,
  ): Promise<unknown> {
    const token = authenticated ? await this.tokenValue() : undefined;
    const url = new URL(`${this.base}${path}`);
    for (const [key, value] of Object.entries(query ?? {}))
      url.searchParams.set(key, String(value));
    const multipart = body instanceof FormData;
    let response: Response;
    try {
      response = await this.transport(url, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: {
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body && !multipart ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? (multipart ? body : JSON.stringify(body)) : undefined,
      });
    } catch {
      throw new ProviderError(
        "VoiceLink request did not complete. Check operation status before retrying.",
        { outcome: "unknown", operation: path, retrySafe: method === "GET" },
      );
    }
    if (response.status === 401) {
      if (!this.options.accessToken && !reauthenticated) {
        // Do not clear a newer token installed by another concurrent request.
        if (this.token === token) this.token = undefined;
        // VoiceLink tokens can expire between requests. A rejected bearer
        // token is safe to re-authenticate once because the provider rejects
        // the request before executing it.
        return this.send(method, path, body, query, authenticated, true);
      }
      if (!this.options.accessToken) this.token = undefined;
      throw new ProviderError("VoiceLink authentication expired or was rejected", {
        providerStatus: 401,
      });
    }
    // Raw provider errors may contain passwords, KYC identifiers or document URLs. Never forward them.
    const raw: unknown = await response.json().catch(() => null);
    const parsed = envelope.safeParse(raw);
    const providerMessage =
      typeof raw === "object" && raw !== null && "message" in raw && typeof raw.message === "string"
        ? raw.message.trim()
        : undefined;
    if (!response.ok || !parsed.success || !parsed.data.status)
      throw new ProviderError("VoiceLink could not complete the operation", {
        providerStatus: response.status,
        operation: path,
        providerMessage: providerMessage?.slice(0, 240),
        outcome: response.status >= 500 || !parsed.success ? "unknown" : "rejected",
        transientTimeout:
          response.status === 422 && providerMessage?.toLowerCase() === "backend timed out. try again.",
      });
    return parsed.data.data;
  }

  private clientId(id: number): number {
    return positiveId.parse(id);
  }
  profile() {
    return this.send("GET", "/reseller/profile");
  }
  clients() {
    return this.send("GET", "/reseller/clients");
  }
  billing() {
    return this.send("GET", "/reseller/billing");
  }
  async createClient(input: {
    first_name: string;
    last_name: string;
    username: string;
    email: string;
    password: string;
    phone?: string;
    channel_count: number;
    negative_threshold: number;
    plan_type?: "limited" | "unlimited";
    pulse_seconds?: number;
    inbound_rate?: number;
    outbound_rate?: number;
    wallet_bypass?: 0 | 1;
  }): Promise<number> {
    const data = await this.send("POST", "/reseller/client/create", input);
    return z.object({ client_id: positiveId }).parse(data).client_id;
  }
  updateClient(
    id: number,
    input: {
      first_name: string;
      last_name: string;
      username: string;
      email: string;
      phone?: string;
      is_active: 0 | 1;
      channel_count: number;
      negative_threshold: number;
      plan_type?: "limited" | "unlimited";
      pulse_seconds?: number;
      inbound_rate?: number;
      outbound_rate?: number;
      wallet_bypass?: 0 | 1;
    },
  ) {
    return this.send(
      "POST",
      `/reseller/client/update/${this.clientId(id)}`,
      {
        ...input,
        first_name: z.string().trim().min(1).max(100).parse(input.first_name),
        last_name: z.string().trim().min(1).max(100).parse(input.last_name),
        username: z.string().trim().min(1).max(100).parse(input.username),
        email: z.string().email().parse(input.email),
        is_active: z.union([z.literal(0), z.literal(1)]).parse(input.is_active),
        channel_count: z.number().int().min(1).max(10_000).parse(input.channel_count),
        negative_threshold: z.number().nonpositive().parse(input.negative_threshold),
      },
    );
  }
  deleteClient(id: number) {
    return this.send(
      "DELETE",
      `/reseller/client/delete/${this.clientId(id)}`,
    );
  }
  channelPurchases(input?: {
    client_id?: number;
    status?: 1 | 2 | 3 | 4;
    page?: number;
    per_page?: number;
  }) {
    return this.send("GET", "/reseller/channel/list", undefined, {
      ...(input?.client_id === undefined
        ? {}
        : { client_id: this.clientId(input.client_id) }),
      ...(input?.status === undefined ? {} : { status: input.status }),
      ...(input?.page === undefined
        ? {}
        : { page: z.number().int().positive().parse(input.page) }),
      ...(input?.per_page === undefined
        ? {}
        : {
            per_page: z.number().int().min(1).max(100).parse(input.per_page),
          }),
    });
  }
  unassignChannels(clientId: number, purchaseId: number) {
    return this.send("POST", "/reseller/channel/unassign", {
      client_id: this.clientId(clientId),
      purchase_id: this.clientId(purchaseId),
    });
  }
  releaseChannelPurchase(purchaseId: number, releaseMode: 1 | 2) {
    return this.send("POST", "/reseller/channel/release", {
      purchase_id: this.clientId(purchaseId),
      release_mode: z.union([z.literal(1), z.literal(2)]).parse(releaseMode),
    });
  }
  kycStatus(id: number) {
    return this.send("GET", "/reseller/kyc/status", undefined, {
      client_id: this.clientId(id),
    });
  }
  registerKyc(id: number, input: z.infer<typeof voiceLinkKycDetailsSchema>) {
    return this.send("POST", "/reseller/kyc/step-1-register-details", {
      ...voiceLinkKycDetailsSchema.parse(input),
      client_id: this.clientId(id),
    });
  }
  verifyPan(id: number, input: { pan_number: string; pan_holder_name: string }) {
    const data = z
      .object({
        pan_number: z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/),
        pan_holder_name: z.string().trim().min(1).max(200),
      })
      .parse(input);
    return this.send("POST", "/reseller/kyc/step-2-pan-verify", {
      ...data,
      client_id: this.clientId(id),
    });
  }
  async startAadhaar(id: number, redirectUrl: string) {
    z.string().url().max(500).parse(redirectUrl);
    const data = await this.send("POST", "/reseller/kyc/step-3-aadhaar-init", {
      client_id: this.clientId(id),
      redirect_url: redirectUrl,
    });
    return z
      .object({
        request_id: z.string().nullable().optional(),
        redirect_url: z.string().url().nullable().optional(),
        current_step: z.string().optional(),
        kyc_status: z.union([z.string(), z.number(), z.boolean()]).optional(),
        aadhaar_verified: z.union([z.string(), z.number(), z.boolean()]).optional(),
        aadhaar_document_uploaded: z.union([z.string(), z.number(), z.boolean()]).optional(),
      })
      .passthrough()
      .parse(data);
  }
  async verifyGst(id: number, gstNumber: string) {
    const body = {
      client_id: this.clientId(id),
      gst_number: z.string().regex(/^[0-9A-Z]{15}$/).parse(gstNumber),
    };
    // VoiceLink occasionally returns a transient 422 while its GST service
    // is waiting on the government lookup. Retry only that explicit response;
    // other provider failures remain fail-closed and are not replayed.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.send("POST", "/reseller/kyc/step-4-gst-verify", body);
      } catch (error) {
        const details = error instanceof ProviderError ? error.details : undefined;
        const transientTimeout =
          typeof details === "object" && details !== null &&
          "transientTimeout" in details && details.transientTimeout === true;
        if (!transientTimeout || attempt === 2) throw error;
        await this.wait(500 * 2 ** attempt);
      }
    }
    throw new ProviderError("VoiceLink GST verification did not complete");
  }
  uploadDocument(id: number, type: "pan" | "aadhaar" | "gst", file: Blob, name: string) {
    if (
      !file.size ||
      file.size > 10 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "application/pdf"].includes(file.type)
    )
      throw new ValidationError("Upload a JPG, PNG or PDF document up to 10 MB");
    const body = new FormData();
    body.set("client_id", String(this.clientId(id)));
    body.set("document_type", z.enum(["pan", "aadhaar", "gst"]).parse(type));
    body.set("document", file, name);
    return this.send("POST", "/reseller/kyc/upload-document", body);
  }
  // Client final-submit, photo/signature and payments intentionally have no invented API calls.
  didTypes() {
    return this.send("GET", "/reseller/did-types");
  }
  availableDids(type: number, months: number, number?: string) {
    return this.send("GET", "/reseller/purchase/dids", undefined, {
      country_code: "+91",
      type: this.clientId(type),
      months: z.number().int().min(1).max(36).parse(months),
      ...(number ? { number } : {}),
    });
  }
  lockDid(didId: number, months: number) {
    return this.send("POST", "/reseller/purchase/lock-did", {
      did_ids: [this.clientId(didId)],
      months: z.number().int().min(1).max(36).parse(months),
    });
  }
  /**
   * Creates a provider channel order. The order is only charged when
   * confirmPurchase is called; callers must persist the order id before
   * confirming so a timeout can be reconciled safely.
   */
  async addChannel(channelCount: number, months: number, orderId?: number) {
    const data = await this.send("POST", "/reseller/purchase/add-channel", {
      channel_count: z.number().int().min(1).max(1000).parse(channelCount),
      months: z.number().int().min(1).max(36).parse(months),
      ...(orderId === undefined ? {} : { order_id: this.clientId(orderId) }),
    });
    return z
      .object({ order_id: positiveId })
      .passthrough()
      .parse(data);
  }
  purchaseSummary(orderId: number) {
    return this.send("GET", `/reseller/purchase/summary/${this.clientId(orderId)}`);
  }
  confirmPurchase(orderId: number) {
    return this.send("POST", "/reseller/purchase/confirm", {
      order_id: this.clientId(orderId),
    });
  }
  purchasedDids(id: number) {
    return this.send("GET", "/reseller/did/purchased", undefined, {
      client_id: this.clientId(id),
    });
  }
  mapDid(id: number, didId: number, record: boolean) {
    return this.send("POST", "/reseller/client/map-did", {
      client_id: this.clientId(id),
      did_id: this.clientId(didId),
      user_status: 2,
      call_recording: record ? 1 : 0,
    });
  }
  allocateWallet(id: number, amount: string, description: string) {
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) < 0.01)
      throw new ValidationError("Invalid INR amount");
    return this.send("POST", `/reseller/client/allocate-wallet/${this.clientId(id)}`, {
      amount,
      description: z.string().min(3).max(500).parse(description),
    });
  }
  createBot(id: number, name: string, websocketUrl: string, webhookUrl: string) {
    if (
      new URL(websocketUrl).protocol !== "wss:" ||
      new URL(webhookUrl).protocol !== "https:"
    )
      throw new ValidationError("VoiceLink requires secure WSS and HTTPS endpoints");
    return this.send("POST", "/websocket-bot/create", {
      client_id: this.clientId(id),
      bot_name: name,
      status: 1,
      websocket_url: websocketUrl,
      webhook_url: webhookUrl,
      audio_format: "alaw",
      noise_cancel: 1,
      // Pipecat streaming bots use VoiceLink's standard media path. The
      // provider's separate WebSocket API mode causes answered calls to be
      // released before the media handshake is delivered.
      websocket_api: 0,
    });
  }
  updateBot(
    botId: number,
    clientId: number,
    name: string,
    websocketUrl: string,
    webhookUrl: string,
  ) {
    return this.send("POST", `/websocket-bot/update/${this.clientId(botId)}`, {
      client_id: this.clientId(clientId),
      bot_name: name,
      status: 1,
      websocket_url: websocketUrl,
      webhook_url: webhookUrl,
      audio_format: "alaw",
      noise_cancel: 1,
      websocket_api: 0,
    });
  }
  /** List reseller WebSocket bots so tenant provisioning can reuse an existing bot. */
  bots() {
    return this.send("GET", "/websocket-bot/list");
  }
  createRouting(didId: number, botId: number) {
    return this.send("POST", "/call-routing/create", {
      did_id: this.clientId(didId),
      status: 1,
      for_inbound_call: 3,
      for_outbound_call: 3,
      inbound_websocket_bot_id: this.clientId(botId),
      outbound_websocket_bot_id: this.clientId(botId),
    });
  }
  routingList() {
    return this.send("GET", "/call-routing/list");
  }
  updateRouting(routingId: number, didId: number, botId: number) {
    return this.send("POST", `/call-routing/update/${this.clientId(routingId)}`, {
      did_id: this.clientId(didId),
      status: 1,
      for_inbound_call: 3,
      for_outbound_call: 3,
      inbound_websocket_bot_id: this.clientId(botId),
      outbound_websocket_bot_id: this.clientId(botId),
    });
  }
  addLead(didNumber: string, customerNumber: string, parameters: Record<string, string>) {
    const digits = customerNumber.replace(/^\+?91(?=\d{10}$)/, "");
    if (!/^[6-9]\d{9}$/.test(digits))
      throw new ValidationError("An Indian mobile destination is required");
    return this.send("POST", "/add_lead", {
      did_number: z
        .string()
        .regex(/^\+?\d{10,15}$/)
        .parse(didNumber),
      customer_number: digits,
      country_code: "91",
      custom_parameters: JSON.stringify(parameters),
    });
  }
  callDetails(callId: string) {
    return this.send("GET", "/call-log/details", undefined, { call_id: callId });
  }
}
