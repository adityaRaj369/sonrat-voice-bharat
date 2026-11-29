import { db } from "@sonrat/database";
import { logger } from "../lib/logger.js";

export interface AuditInput {
  organizationId?: string | null;
  actorUserId?: string | null;
  action: string;
  resource: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  requestId?: string;
  outcome?: "success" | "failure";
  before?: unknown;
  after?: unknown;
  ipAddress?: string;
  userAgent?: string;
}

const SENSITIVE_KEY =
  /(password|token|secret|api[_-]?key|authorization|cookie|clientsecret)/i;

function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 5 || value == null) return value;
  if (typeof value === "string")
    return value.length > 4000 ? `${value.slice(0, 4000)}...[truncated]` : value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value))
    return value.slice(0, 100).map((item) => sanitize(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .slice(0, 200)
      .map(([key, item]) => [
        key,
        SENSITIVE_KEY.test(key) ? "[REDACTED]" : sanitize(item, depth + 1),
      ]),
  );
}

function metadataFor(input: AuditInput): Record<string, unknown> {
  return {
    ...(input.metadata ?? {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.outcome ? { outcome: input.outcome } : {}),
    ...(input.before !== undefined ? { before: sanitize(input.before) } : {}),
    ...(input.after !== undefined ? { after: sanitize(input.after) } : {}),
  };
}

export class AuditService {
  async log(input: AuditInput): Promise<void> {
    const data = {
      organizationId: input.organizationId ?? null,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      resource: input.resource,
      resourceId: input.resourceId,
      metadata: metadataFor(input) as object,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    };
    const retryDelaysMs = [0, 50, 200];

    for (let attempt = 0; attempt < retryDelaysMs.length; attempt += 1) {
      const retryDelayMs = retryDelaysMs[attempt] ?? 0;
      if (retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
      try {
        await db.auditLog.create({ data });
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : "unknown";
        if (attempt === retryDelaysMs.length - 1) {
          logger.error("audit_log_failed", {
            action: input.action,
            attempts: retryDelaysMs.length,
            message,
          });
          return;
        }
        logger.warn("audit_log_retrying", {
          action: input.action,
          attempt: attempt + 1,
          message,
        });
      }
    }
  }
}
