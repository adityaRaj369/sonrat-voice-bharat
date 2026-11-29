import { http } from "./http";
import type {
  Call,
  Campaign,
  CampaignReport,
  Contact,
  CursorPage,
} from "@/lib/types";
import { requestId } from "@/lib/request-id";

const BASE = "/api/v1/campaigns";

export type CreateCampaignInput = {
  name: string;
  description?: string | null;
  agentId: string;
  phoneNumberId?: string | null;
  objective: string;
  salesInstructions?: string | null;
  campaignInstructions?: string | null;
  whatsappFollowUpEnabled?: boolean;
  whatsappFollowUpMessage?: string | null;
  whatsappProductIds?: string[];
  whatsappIncludeProductImages?: boolean;
  callingHoursStart?: string;
  callingHoursEnd?: string;
  timezone?: string;
  language?: string;
  maxAttempts?: number;
  retryDelayMinutes?: number;
  concurrencyLimit?: number;
  callTimeoutSeconds?: number;
  callbackBehavior?: string | null;
  priority?: number;
  startAt?: string | null;
  endAt?: string | null;
  contactIds?: string[];
};

export type CampaignContact = {
  id: string;
  campaignId?: string;
  contactId: string;
  status?: string;
  attemptCount?: number;
  nextAttemptAt?: string | null;
  lastCallId?: string | null;
  createdAt?: string;
  contact?: Contact;
};

export const campaignsApi = {
  list: (query?: {
    cursor?: string;
    limit?: number;
    search?: string;
    status?: string;
    agentId?: string;
  }) => http.get<CursorPage<Campaign> & { total: number }>(BASE, query),
  get: (id: string) => http.get<Campaign>(`${BASE}/${id}`),
  preflight: (id: string) =>
    http.get<{
      ready: boolean;
      checks: Array<{
        id: string;
        label: string;
        ready: boolean;
        message: string;
      }>;
    }>(`${BASE}/${id}/preflight`),
  create: (body: CreateCampaignInput) =>
    http.post<Campaign>(BASE, body, { idempotencyKey: requestId() }),
  update: (id: string, body: Partial<CreateCampaignInput>) =>
    http.patch<Campaign>(`${BASE}/${id}`, body),
  remove: (id: string) => http.delete<{ ok: true }>(`${BASE}/${id}`),
  start: (id: string) =>
    http.post<Campaign>(`${BASE}/${id}/start`, undefined, {
      idempotencyKey: requestId(),
    }),
  pause: (id: string) => http.post<Campaign>(`${BASE}/${id}/pause`),
  cancel: (id: string) => http.post<Campaign>(`${BASE}/${id}/cancel`),
  contacts: (id: string, query?: { cursor?: string; limit?: number }) =>
    http.get<CursorPage<CampaignContact>>(`${BASE}/${id}/contacts`, query),
  addContacts: (id: string, contactIds: string[]) =>
    http.post<{ added: number }>(`${BASE}/${id}/contacts`, { contactIds }),
  removeContact: (id: string, contactId: string) =>
    http.delete<{ removed: number }>(`${BASE}/${id}/contacts/${contactId}`),
  calls: (id: string, query?: { cursor?: string; limit?: number }) =>
    http.get<CursorPage<Call>>(`${BASE}/${id}/calls`, query),
  report: (
    id: string,
    query?: {
      cursor?: string;
      limit?: number;
      outcome?: string;
      search?: string;
    },
  ) => http.get<CampaignReport>(`${BASE}/${id}/report`, query),
  reportExport: (
    id: string,
    query?: {
      cursor?: string;
      limit?: number;
      outcome?: string;
      search?: string;
    },
  ) => http.get<CampaignReport>(`${BASE}/${id}/report/export`, query),
};
