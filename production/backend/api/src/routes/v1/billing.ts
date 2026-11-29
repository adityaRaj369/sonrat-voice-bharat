import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { AppVariables } from "../../lib/crypto.js";
import { authMiddleware, requirePerm } from "../../middleware/auth.js";
import { tenantMiddleware, getOrgId, getUserId } from "../../middleware/tenant.js";
import { CashfreeBillingService } from "../../services/cashfree-billing.service.js";
import { CreditService } from "../../services/credit.service.js";

const billing = new Hono<{ Variables: AppVariables }>();
billing.use("*", authMiddleware, tenantMiddleware);

billing.get("/cashfree/status", requirePerm("billing.read"), async (c) =>
  c.json(await new CashfreeBillingService().status(getOrgId(c))),
);

billing.get("/plans", requirePerm("billing.read"), async (c) =>
  c.json(await new CreditService().plans()),
);

billing.get("/credits", requirePerm("billing.read"), async (c) =>
  c.json(await new CreditService().summary(getOrgId(c))),
);

billing.post(
  "/cashfree/subscription",
  requirePerm("settings.write"),
  zValidator("json", z.object({
    phone: z.string().min(10).max(16),
    planKey: z.string().min(2).max(40).optional(),
  })),
  async (c) => c.json(await new CashfreeBillingService().checkout(
    getOrgId(c), getUserId(c), c.req.valid("json"),
  )),
);

billing.post(
  "/cashfree/topup",
  requirePerm("settings.write"),
  zValidator("json", z.object({
    phone: z.string().min(10).max(16),
    packKey: z.string().min(2).max(40),
  })),
  async (c) => c.json(await new CashfreeBillingService().topUpCheckout(
    getOrgId(c), getUserId(c), c.req.valid("json"),
  )),
);

export default billing;
