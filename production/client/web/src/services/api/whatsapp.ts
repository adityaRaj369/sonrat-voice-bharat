import { http } from "./http";

export type WhatsAppConnection = {
  id: string;
  provider: string;
  wabaId: string | null;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  agentId: string | null;
  orderTemplateName: string | null;
  ticketTemplateName: string | null;
  genericTemplateName: string | null;
  status: string;
  lastHealthCheckAt: string | null;
  lastProviderError: string | null;
  hasCredentials: boolean;
  ownershipMode: "ORGANIZATION_OWNED";
  messagingReady?: boolean;
  webhookReady?: boolean;
  webhookUrl?: string;
  webhookVerifyToken?: string;
  hasAppSecret?: boolean;
  subscriptionStatus?: "subscribed" | "not_configured" | "rejected";
};

export type WhatsAppTemplate = {
  id: string;
  name: string;
  language: string;
  category: string;
  body: string;
  status: string;
  providerId?: string | null;
  rejectionReason?: string | null;
  variables: unknown;
};

export type WhatsAppConversation = {
  id: string;
  customerPhone: string;
  status: string;
  windowExpiresAt?: string | null;
  updatedAt: string;
  contact?: { id: string; name: string; normalizedPhone: string | null } | null;
  messages?: Array<{
    id: string;
    direction: string;
    type: string;
    body: string | null;
    templateName: string | null;
    status: string;
    errorCode: string | null;
    errorMessage: string | null;
    createdAt: string;
    sentAt: string | null;
    deliveredAt: string | null;
    readAt: string | null;
    orderId: string | null;
    ticketId: string | null;
    metadata: unknown;
  }>;
  calls?: Array<{
    id: string;
    direction: string;
    status: string;
    provider: string;
    providerCallId: string | null;
    startedAt: string | null;
    endedAt: string | null;
    agent: { id: string; name: string } | null;
    contact: {
      id: string;
      name: string;
      normalizedPhone: string | null;
    } | null;
  }>;
};

export type WhatsAppQueuedMessage = {
  id: string;
  status: "QUEUED" | "SENT" | "DELIVERED" | "READ" | "FAILED";
  providerMessageId?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
};

const BASE = "/api/v1/whatsapp";

export const whatsappApi = {
  connection: () =>
    http.get<{ connection: WhatsAppConnection | null }>(`${BASE}/connection`),
  rotateWebhookToken: () =>
    http.post<{ webhookVerifyToken: string }>(
      `${BASE}/connection/webhook-token`,
      {},
    ),
  connect: (body: {
    wabaId: string;
    phoneNumberId: string;
    accessToken: string;
    appSecret: string;
    displayPhoneNumber?: string;
    agentId: string;
    orderTemplateName?: string;
    ticketTemplateName?: string;
    genericTemplateName?: string;
  }) =>
    http.post<{ connection: WhatsAppConnection }>(`${BASE}/connection`, body),
  updateSettings: (body: {
    agentId?: string;
    orderTemplateName?: string | null;
    ticketTemplateName?: string | null;
    genericTemplateName?: string | null;
  }) =>
    http.patch<{ connection: WhatsAppConnection }>(`${BASE}/connection`, body),
  updateAccessToken: (accessToken: string) =>
    http.post<{ connection: WhatsAppConnection }>(
      `${BASE}/connection/access-token`,
      { accessToken },
    ),
  updateAppSecret: (appSecret: string) =>
    http.post<{ connection: WhatsAppConnection }>(
      `${BASE}/connection/app-secret`,
      { appSecret },
    ),
  disconnect: () => http.delete<{ ok: true }>(`${BASE}/connection`),
  health: () =>
    http.post<{ connection: WhatsAppConnection }>(
      `${BASE}/connection/health`,
      {},
    ),
  subscribe: () =>
    http.post<{ connection: WhatsAppConnection }>(
      `${BASE}/connection/subscribe`,
      {},
    ),
  templates: () => http.get<{ items: WhatsAppTemplate[] }>(`${BASE}/templates`),
  syncTemplates: () =>
    http.post<{ items: WhatsAppTemplate[] }>(`${BASE}/templates/sync`, {}),
  createTemplate: (body: {
    name: string;
    language: string;
    category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
    body: string;
    variables?: string[];
  }) => http.post<WhatsAppTemplate>(`${BASE}/templates`, body),
  deleteTemplate: (id: string) =>
    http.delete<{ ok: true }>(`${BASE}/templates/${id}`),
  optIn: (body: { phone: string; source: string; categories?: string[] }) =>
    http.post(`${BASE}/opt-ins`, body),
  optOut: (phone: string) => http.post(`${BASE}/opt-outs`, { phone }),
  send: (body: {
    phone: string;
    body?: string;
    type?: string;
    templateName?: string;
    orderId?: string;
    ticketId?: string;
    metadata?: Record<string, unknown>;
  }) => http.post<WhatsAppQueuedMessage>(`${BASE}/messages`, body),
  conversations: (params?: {
    search?: string;
    status?: string;
    limit?: number;
  }) =>
    http.get<{ items: WhatsAppConversation[] }>(
      `${BASE}/conversations${
        params
          ? `?${new URLSearchParams(
              Object.entries(params)
                .filter(([, value]) => value)
                .map(([key, value]) => [key, String(value)]),
            )}`
          : ""
      }`,
    ),
  conversation: (id: string) =>
    http.get<{ conversation: WhatsAppConversation }>(
      `${BASE}/conversations/${id}`,
    ),
  uploadMedia: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return http.post<{ url: string; key: string; name: string; size: number }>(
      `${BASE}/media`,
      undefined,
      { formData },
    );
  },
  bulk: (body: {
    phones: string[];
    templateName: string;
    templateVariables?: string[];
    metadata?: Record<string, unknown>;
  }) =>
    http.post<{
      total: number;
      queued: number;
      failed: number;
      results: Array<{ phone: string; queued: boolean; error?: string }>;
    }>(`${BASE}/bulk`, body),
};
