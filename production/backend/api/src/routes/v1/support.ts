import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import {
  createTicketSchema,
  updateTicketSchema,
  supportTicketListSchema,
  AuthorizationError,
  authorizeFollowUpSchema,
  updateFollowUpSchema,
} from "@sonrat/shared";
import type { AppVariables } from "../../lib/crypto.js";
import { authMiddleware, requirePerm } from "../../middleware/auth.js";
import { tenantMiddleware, getOrgId, getUserId } from "../../middleware/tenant.js";
import { idempotencyMiddleware } from "../../middleware/idempotency.js";
import { SupportService } from "../../services/support.service.js";
const support = new Hono<{ Variables: AppVariables }>();
const service = new SupportService();
support.use("*", authMiddleware, tenantMiddleware);
support.get(
  "/tickets",
  requirePerm("support.tickets.read"),
  zValidator("query", supportTicketListSchema),
  async (c) => c.json(await service.list(getOrgId(c), c.req.valid("query"))),
);
support.get("/tickets/:id", requirePerm("support.tickets.read"), async (c) =>
  c.json(await service.get(getOrgId(c), c.req.param("id")!)),
);
support.post(
  "/tickets",
  requirePerm("support.tickets.write"),
  idempotencyMiddleware(),
  zValidator("json", createTicketSchema),
  async (c) =>
    c.json(
      await service.create(
        getOrgId(c),
        getUserId(c),
        c.req.valid("json"),
        c.req.header("Idempotency-Key") || randomUUID(),
      ),
      201,
    ),
);
support.patch(
  "/tickets/:id",
  requirePerm("support.tickets.write"),
  zValidator("json", updateTicketSchema),
  async (c) => {
    const input = c.req.valid("json");
    const permissions = c.get("permissions") || [];
    if (
      input.assigneeUserId !== undefined &&
      !permissions.includes("support.tickets.assign")
    ) {
      throw new AuthorizationError("Missing permission: support.tickets.assign");
    }
    if (input.status) {
      const current = await service.get(getOrgId(c), c.req.param("id")!);
      const statusNeedsResolutionPermission =
        input.status === "resolved" ||
        input.status === "closed" ||
        current.status === "resolved" ||
        current.status === "closed";
      if (
        input.status !== current.status &&
        statusNeedsResolutionPermission &&
        !permissions.includes("support.tickets.resolve")
      ) {
        throw new AuthorizationError("Missing permission: support.tickets.resolve");
      }
    }
    return c.json(
      await service.update(getOrgId(c), getUserId(c), c.req.param("id")!, input),
    );
  },
);
support.delete("/tickets/:id", requirePerm("support.tickets.delete"), async (c) =>
  c.json(await service.remove(getOrgId(c), getUserId(c), c.req.param("id")!)),
);
support.post(
  "/tickets/:id/inform",
  requirePerm("support.tickets.resolve"),
  zValidator(
    "json",
    z
      .object({
        resolution: z.string().trim().max(10000).optional(),
        comment: z.string().trim().max(10000).optional(),
      })
      .default({}),
  ),
  async (c) =>
    c.json(
      await service.informCustomer(
        getOrgId(c),
        getUserId(c),
        c.req.param("id")!,
        c.req.valid("json"),
      ),
    ),
);
support.post(
  "/tickets/:id/follow-ups",
  requirePerm("support.tickets.resolve"),
  zValidator("json", authorizeFollowUpSchema),
  async (c) => c.json(await service.authorizeFollowUp(getOrgId(c), getUserId(c), c.req.param("id")!, c.req.valid("json")), 201),
);
support.patch(
  "/tickets/:id/follow-ups/:followUpId",
  requirePerm("support.tickets.resolve"),
  zValidator("json", updateFollowUpSchema),
  async (c) => c.json(await service.updateFollowUp(getOrgId(c), getUserId(c), c.req.param("id")!, c.req.param("followUpId")!, c.req.valid("json"))),
);
export default support;
