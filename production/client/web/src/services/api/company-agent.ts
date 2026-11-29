import { http } from "./http";
import { requestId } from "@/lib/request-id";
import type { CursorPage } from "@/lib/types";

export type CompanyProduct = {
  id: string;
  agentId?: string | null;
  sku: string;
  name: string;
  category: string;
  description?: string | null;
  priceMinor: number;
  currency: string;
  stock: number;
  imageUrl?: string | null;
  imageStorageKey?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CompanyOrderItem = {
  id: string;
  productId?: string | null;
  sku: string;
  name: string;
  quantity: number;
  unitMinor: number;
  currency: string;
};

export type CompanyOrder = {
  id: string;
  agentId?: string | null;
  contactId?: string | null;
  callId?: string | null;
  status: "cart" | "confirmed" | "preparing" | "prepared" | "processing" | "out_for_delivery" | "delivered" | "cancelled";
  customerName?: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  paymentMethod?: string | null;
  totalMinor: number;
  currency: string;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  whatsappNotification?:
    | { queued: true }
    | { skipped: true; reason: string }
    | null;
  items: CompanyOrderItem[];
  call?: {
    id: string;
    providerCallId?: string | null;
    durationSeconds?: number | null;
    status: string;
    outcome?: string | null;
  } | null;
  contact?: {
    id: string;
    name: string;
    rawPhone: string;
    normalizedPhone?: string | null;
    email?: string | null;
  } | null;
};

const base = "/api/v1/company-agent";

export const companyAgentApi = {
  listProducts: (query: {
    cursor?: string;
    limit?: number;
    search?: string;
    agentId?: string;
    activeOnly?: boolean;
  }) => http.get<CursorPage<CompanyProduct>>(`${base}/products`, query),
  createProduct: (body: unknown) =>
    http.post<CompanyProduct>(`${base}/products`, body, {
      idempotencyKey: requestId(),
    }),
  updateProduct: (id: string, body: unknown) =>
    http.patch<CompanyProduct>(`${base}/products/${id}`, body),
  uploadProductImage: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return http.upload<CompanyProduct>(`${base}/products/${id}/image`, form);
  },
  removeProduct: (id: string) => http.delete<{ ok: true }>(`${base}/products/${id}`),
  listOrders: (query: {
    cursor?: string;
    limit?: number;
    search?: string;
    status?: string;
    agentId?: string;
  }) => http.get<CursorPage<CompanyOrder>>(`${base}/orders`, query),
  getOrder: (id: string) => http.get<CompanyOrder>(`${base}/orders/${id}`),
  updateOrder: (id: string, body: unknown) =>
    http.patch<CompanyOrder>(`${base}/orders/${id}`, body),
  removeOrder: (id: string) => http.delete<{ ok: true }>(`${base}/orders/${id}`),
  confirmOrder: (id: string, body: unknown) =>
    http.post<CompanyOrder>(`${base}/orders/${id}/confirm`, body),
  cancelOrder: (id: string, reason?: string) =>
    http.post<CompanyOrder>(`${base}/orders/${id}/cancel`, { reason }),
};
