import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import {
  addOrderItemSchema,
  companyOrderStatuses,
  createCompanyOrderSchema,
  createCompanyProductSchema,
  paginationSchema,
  updateCompanyOrderSchema,
  updateCompanyProductSchema,
  ValidationError,
} from "@sonrat/shared";
import type { AppVariables } from "../../lib/crypto.js";
import { authMiddleware, requirePerm } from "../../middleware/auth.js";
import { idempotencyMiddleware } from "../../middleware/idempotency.js";
import { getOrgId, getUserId, tenantMiddleware } from "../../middleware/tenant.js";
import { CompanyAgentService } from "../../services/company-agent.service.js";

const companyAgent = new Hono<{ Variables: AppVariables }>();
const service = new CompanyAgentService();

companyAgent.use("*", authMiddleware, tenantMiddleware);

companyAgent.get(
  "/products",
  requirePerm("company_agent.products.read"),
  zValidator(
    "query",
    paginationSchema.extend({
      search: z.string().max(200).optional(),
      agentId: z.string().uuid().optional(),
      activeOnly: z.preprocess((val) => val === "true" || val === true ? true : val === "false" || val === false ? false : undefined, z.boolean().optional()).optional(),
    }),
  ),
  async (c) => c.json(await service.listProducts(getOrgId(c), c.req.valid("query"))),
);

companyAgent.post(
  "/products",
  requirePerm("company_agent.products.write"),
  idempotencyMiddleware(),
  zValidator("json", createCompanyProductSchema),
  async (c) =>
    c.json(
      await service.createProduct(getOrgId(c), c.req.valid("json"), getUserId(c)),
      201,
    ),
);

companyAgent.patch(
  "/products/:id",
  requirePerm("company_agent.products.write"),
  zValidator("json", updateCompanyProductSchema),
  async (c) =>
    c.json(
      await service.updateProduct(
        getOrgId(c),
        c.req.param("id")!,
        c.req.valid("json"),
        getUserId(c),
      ),
    ),
);

companyAgent.post(
  "/products/:id/image",
  requirePerm("company_agent.products.write"),
  async (c) => {
    const form = await c.req.parseBody();
    const uploaded = form.file;
    if (!uploaded || typeof uploaded !== "object" || !("arrayBuffer" in uploaded)) {
      throw new ValidationError("An image file is required");
    }
    const file = uploaded as File;
    const body = Buffer.from(await file.arrayBuffer());
    return c.json(
      await service.uploadProductImage(
        getOrgId(c),
        c.req.param("id")!,
        { body, contentType: file.type, fileName: file.name, size: body.byteLength },
        getUserId(c),
      ),
    );
  },
);

companyAgent.delete(
  "/products/:id",
  requirePerm("company_agent.products.write"),
  async (c) =>
    c.json(await service.removeProduct(getOrgId(c), c.req.param("id")!, getUserId(c))),
);

companyAgent.get(
  "/orders",
  requirePerm("company_agent.orders.read"),
  zValidator(
    "query",
    paginationSchema.extend({
      search: z.string().max(200).optional(),
      status: z.enum(companyOrderStatuses).optional(),
      agentId: z.string().uuid().optional(),
    }),
  ),
  async (c) => c.json(await service.listOrders(getOrgId(c), c.req.valid("query"))),
);

companyAgent.get("/orders/:id", requirePerm("company_agent.orders.read"), async (c) =>
  c.json(await service.getOrder(getOrgId(c), c.req.param("id")!)),
);

companyAgent.post(
  "/orders",
  requirePerm("company_agent.orders.write"),
  idempotencyMiddleware(),
  zValidator("json", createCompanyOrderSchema),
  async (c) =>
    c.json(
      await service.createOrder(
        getOrgId(c),
        c.req.valid("json"),
        c.req.header("Idempotency-Key") || randomUUID(),
        getUserId(c),
      ),
      201,
    ),
);

companyAgent.patch(
  "/orders/:id",
  requirePerm("company_agent.orders.write"),
  zValidator("json", updateCompanyOrderSchema),
  async (c) =>
    c.json(
      await service.updateOrder(
        getOrgId(c),
        c.req.param("id")!,
        c.req.valid("json"),
        getUserId(c),
      ),
    ),
);

companyAgent.delete("/orders/:id", requirePerm("company_agent.orders.write"), async (c) =>
  c.json(await service.removeOrder(getOrgId(c), c.req.param("id")!, getUserId(c))),
);

companyAgent.post(
  "/orders/:id/items",
  requirePerm("company_agent.orders.write"),
  zValidator("json", addOrderItemSchema),
  async (c) =>
    c.json(
      await service.addItem(
        getOrgId(c),
        c.req.param("id")!,
        c.req.valid("json"),
        getUserId(c),
      ),
    ),
);

companyAgent.delete(
  "/orders/:id/items/:sku",
  requirePerm("company_agent.orders.write"),
  zValidator("query", z.object({ quantity: z.coerce.number().int().min(1).optional() })),
  async (c) =>
    c.json(
      await service.removeItem(
        getOrgId(c),
        c.req.param("id")!,
        {
          sku: c.req.param("sku")!,
          quantity: c.req.valid("query").quantity,
        },
        getUserId(c),
      ),
    ),
);

companyAgent.post(
  "/orders/:id/confirm",
  requirePerm("company_agent.orders.write"),
  zValidator(
    "json",
    updateCompanyOrderSchema.pick({
      customerName: true,
      customerPhone: true,
      deliveryAddress: true,
      paymentMethod: true,
      notes: true,
    }),
  ),
  async (c) => {
    const body = c.req.valid("json");
    return c.json(
      await service.confirmOrder(
        getOrgId(c),
        c.req.param("id")!,
        {
          customerName: body.customerName ?? undefined,
          customerPhone: body.customerPhone ?? undefined,
          deliveryAddress: body.deliveryAddress ?? undefined,
          paymentMethod: body.paymentMethod ?? undefined,
          notes: body.notes ?? undefined,
        },
        getUserId(c),
      ),
    );
  },
);

companyAgent.post(
  "/orders/:id/cancel",
  requirePerm("company_agent.orders.write"),
  zValidator("json", z.object({ reason: z.string().max(5000).optional() }).default({})),
  async (c) =>
    c.json(
      await service.cancelOrder(
        getOrgId(c),
        c.req.param("id")!,
        c.req.valid("json").reason,
        getUserId(c),
      ),
    ),
);

export default companyAgent;
