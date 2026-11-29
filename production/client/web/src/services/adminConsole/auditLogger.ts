import { http } from "@/services/api/http";

export type AuditFilters = {
  name?: string;
  email?: string;
  module?: string | string[];
  action?: string | string[];
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
  scope?: string;
};

type AuditEntry = {
  id?: string;
  timestamp?: string;
  timestampUtc?: string;
  timestampRaw?: string;
  user?: string;
  userEmail?: string;
  scope?: string;
  action?: string;
  details?: string;
  pagePath?: string;
  module?: string;
  before?: unknown;
  after?: unknown;
};

type AuditResponse = {
  items: AuditEntry[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasPrev: boolean;
    hasNext: boolean;
  };
};

function toSearchParams(filters: AuditFilters) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    if (Array.isArray(value)) {
      if (value.length) params.set(key, value.join(","));
      return;
    }
    params.set(key, String(value));
  });
  return params.toString();
}

export async function readAuditEntries(filters: AuditFilters = {}, platform = false) {
  const qs = toSearchParams(filters);
  const scope = platform ? "platform" : "org";
  return http.get<AuditResponse>(`/api/v1/access-control/${scope}/audit-logs${qs ? `?${qs}` : ""}`);
}

export async function exportAuditLogs(filters: AuditFilters = {}, platform = false) {
  const result = await readAuditEntries({ ...filters, page: 1, limit: 100 }, platform);
  const header = ["timestamp", "user", "email", "scope", "action", "details", "module"];
  const rows = result.items.map((entry) =>
    [
      entry.timestampUtc || entry.timestamp,
      entry.user,
      entry.userEmail,
      entry.scope,
      entry.action,
      entry.details,
      entry.module || entry.pagePath || "",
    ]
      .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
      .join(","),
  );
  return new Response([header.join(","), ...rows].join("\n"), {
    headers: { "Content-Type": "text/csv;charset=utf-8" },
  });
}
