import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { CashfreeBillingService } from "../../services/cashfree-billing.service.js";

const routes = new Hono();
routes.use("*", bodyLimit({ maxSize: 256_000 }));
routes.post("/", async (c) => {
  const rawBody = await c.req.text();
  return c.json(await new CashfreeBillingService().processWebhook(
    rawBody,
    c.req.header("x-webhook-timestamp"),
    c.req.header("x-webhook-signature"),
  ));
});
export default routes;
