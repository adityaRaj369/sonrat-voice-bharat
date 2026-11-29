import { Hono } from "hono";
import { db } from "@sonrat/database";
import { readShareToken } from "../services/whatsapp.service.js";

const share = new Hono();

share.get("/:token", async (c) => {
  const claims = readShareToken(c.req.param("token"));
  if (!claims) return c.json({ error: "Link expired or invalid" }, 410);
  if (claims.resource === "order") {
    const order = await db.companyOrder.findFirst({ where: { id: claims.resourceId, organizationId: claims.organizationId }, include: { items: true } });
    if (!order) return c.json({ error: "Order not found" }, 404);
    return c.json({ type: "order", reference: `ORD-${order.id.slice(0, 8).toUpperCase()}`, status: order.status, totalMinor: order.totalMinor, currency: order.currency, items: order.items.map((item) => ({ name: item.name, quantity: item.quantity })) });
  }
  const ticket = await db.supportTicket.findFirst({ where: { id: claims.resourceId, organizationId: claims.organizationId } });
  if (!ticket) return c.json({ error: "Ticket not found" }, 404);
  return c.json({ type: "ticket", reference: `TCK-${ticket.id.slice(0, 8).toUpperCase()}`, subject: ticket.subject, status: ticket.status, priority: ticket.priority, resolution: ticket.resolution });
});

export default share;
