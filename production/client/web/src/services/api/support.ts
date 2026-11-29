import { http } from "./http";
import type { CursorPage } from "@/lib/types";
export type Ticket = {
  id: string;
  subject: string;
  description: string;
  category: string;
  subcategory?: string | null;
  priority: "low" | "normal" | "high" | "urgent";
  severity: "low" | "normal" | "high" | "critical";
  status: "new" | "open" | "in_progress" | "awaiting_human" | "pending" | "resolved" | "closed";
  revision: number;
  contactId?: string | null;
  callId?: string | null;
  assigneeUserId?: string | null;
  resolution?: string | null;
  expectedResolution?: string | null;
  aiSummary?: string | null;
  transcriptSnapshot?: Array<{ role: string; content: string; language?: string | null; at?: string | null }>;
  complaintAt?: string | null;
  followUpRequired: boolean;
  followUpStatus: "not_required" | "requested" | "authorized" | "pending" | "completed" | "cancelled";
  dueAt?: string | null;
  createdAt: string;
  updatedAt: string;
  customerPhone?: string | null;
  whatsappNotification?:
    | { queued: true }
    | { skipped: true; reason: string }
    | null;
  contact?: {
    id: string;
    name: string;
    rawPhone: string;
    normalizedPhone?: string | null;
    email?: string | null;
  } | null;
  call?: {
    id: string;
    providerCallId?: string | null;
    durationSeconds?: number | null;
    status: string;
  } | null;
  events?: { id: string; type: string; body: string; createdAt: string }[];
  followUps?: Array<{ id: string; authorizedByUserId: string; action: string; notes?: string | null; scheduledAt?: string | null; status: string; completedAt?: string | null; createdAt: string }>;
};
const base = "/api/v1/support/tickets";
export const supportApi = {
  list: (query: {
    limit: number;
    cursor?: string;
    search?: string;
    status?: string;
    category?: string;
  }) => http.get<CursorPage<Ticket>>(base, query),
  get: (id: string) => http.get<Ticket>(`${base}/${id}`),
  create: (body: unknown, idempotencyKey: string) =>
    http.post<Ticket>(base, body, { idempotencyKey }),
  update: (id: string, body: unknown) => http.patch<Ticket>(`${base}/${id}`, body),
  remove: (id: string) => http.delete<{ ok: true }>(`${base}/${id}`),
  informCustomer: (id: string, body: { resolution?: string; comment?: string }) =>
    http.post<Ticket>(`${base}/${id}/inform`, body),
  authorizeFollowUp: (id: string, body: { action: string; notes?: string; scheduledAt?: string | null }) =>
    http.post<Ticket>(`${base}/${id}/follow-ups`, body),
  updateFollowUp: (id: string, followUpId: string, body: { status: "pending" | "completed" | "cancelled"; notes?: string }) =>
    http.patch<Ticket>(`${base}/${id}/follow-ups/${followUpId}`, body),
};
