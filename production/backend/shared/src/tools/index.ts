import { z } from "zod";
import { CALL_OUTCOMES } from "../constants/index.js";

export const toolInputSchemas = {
  route_to_agent: z.object({
    agentId: z.string().uuid(),
    reason: z.string().trim().min(1).max(500),
  }),
  get_customer: z.object({
    contactId: z.string().uuid().optional(),
    phone: z.string().optional(),
  }),
  update_customer: z.object({
    contactId: z.string().uuid().optional(),
    name: z.string().optional(),
    email: z.string().email().nullable().optional(),
    notes: z.string().optional(),
    leadStatus: z.string().optional(),
    customFields: z.record(z.unknown()).optional(),
  }),
  get_product: z.object({ productName: z.string().optional() }),
  search_products: z.object({ query: z.string().optional() }),
  add_to_cart: z.object({
    productId: z.string().uuid().optional(),
    sku: z.string().optional(),
    productName: z.string().optional(),
    name: z.string().optional(),
    quantity: z.number().int().min(1).max(100).default(1),
  }),
  remove_from_cart: z.object({
    sku: z.string().min(1),
    quantity: z.number().int().min(1).max(100).optional(),
  }),
  get_cart: z.object({}),
  confirm_order: z.object({
    customerName: z.string().trim().min(1),
    customerPhone: z.string().trim().min(7),
    deliveryAddress: z.string().trim().min(10),
    paymentMethod: z.string().trim().min(1),
    confirmationSummary: z.string().trim().min(20),
    customerConfirmed: z.literal(true),
    notes: z.string().optional(),
  }),
  cancel_order: z.object({
    orderId: z.string().trim().min(1).max(64).optional(),
    reason: z.string().optional(),
  }),
  create_lead: z.object({
    contactId: z.string().uuid().optional(),
    status: z.enum([
      "interested",
      "qualified",
      "not_interested",
      "declined",
      "callback_requested",
      "callback",
      "appointment_booked",
      "converted",
      "do_not_call",
      "dnc",
      "wrong_number",
    ]),
    interestLevel: z.string().optional(),
    notes: z.string().optional(),
  }),
  schedule_callback: z.object({
    contactId: z.string().uuid().optional(),
    scheduledAt: z.string().datetime(),
    timezone: z.string().default("UTC"),
    notes: z.string().optional(),
  }),
  transfer_to_human: z.object({ reason: z.string().min(1) }),
  end_call: z.object({
    reason: z.string().optional(),
    outcome: z.enum(CALL_OUTCOMES).optional(),
  }),
  mark_do_not_call: z.object({ reason: z.string().optional() }),
  record_answer: z.object({
    key: z.string().min(1),
    value: z.union([z.string(), z.number(), z.boolean()]),
    rawText: z.string().min(1),
  }),
  create_ticket: z.object({
    subject: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(10000),
    category: z.string().max(100).default("general"),
    subcategory: z.string().max(100).optional(),
    priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
    severity: z.enum(["low", "normal", "high", "critical"]).default("normal"),
    expectedResolution: z.string().max(5000).optional(),
    aiSummary: z.string().max(5000).optional(),
    followUpRequired: z.boolean().default(false),
  }),
  get_ticket: z.object({
    ticketId: z.string().trim().min(1).max(64).optional(),
    customerName: z.string().trim().min(1).max(160).optional(),
    phone: z.string().trim().min(7).max(32).optional(),
  }),
  get_order_status: z.object({
    orderId: z.string().trim().min(1).max(64).optional(),
    customerName: z.string().trim().min(1).max(160).optional(),
    phone: z.string().trim().min(7).max(32).optional(),
  }),
  send_whatsapp: z.object({
    language: z.string().trim().max(20).optional(),
    body: z.string().trim().min(1).max(4096),
    phone: z.string().trim().min(7).max(32).optional(),
    orderId: z.string().trim().min(1).max(64).optional(),
    ticketId: z.string().trim().min(1).max(64).optional(),
    productIds: z.array(z.string().trim().min(1).max(128)).max(25).optional(),
    productNames: z.array(z.string().trim().min(1).max(200)).max(25).optional(),
    includeProductImages: z.boolean().optional(),
    templateName: z.string().trim().min(3).max(100).optional(),
    templateVariables: z.array(z.string().trim().max(1024)).max(10).optional(),
    customerConsented: z.boolean(),
  }),
};
export type ToolName = keyof typeof toolInputSchemas;
export const TOOL_NAMES = Object.keys(toolInputSchemas) as ToolName[];
const string = { type: "string" };
const parameters = (
  properties: Record<string, unknown>,
  required: string[] = [],
) => ({
  type: "object",
  properties,
  required,
});
export const AGENT_TOOLS: {
  name: ToolName;
  description: string;
  parameters: Record<string, unknown>;
}[] = [
  {
    name: "route_to_agent",
    description:
      "Route only when the caller's current request clearly belongs to an eligible specialist in the organization directory and the current agent cannot perform it. Preserve confirmed facts and language. Use only a listed agentId; never invent one or route merely because a keyword appeared.",
    parameters: parameters({ agentId: string, reason: string }, [
      "agentId",
      "reason",
    ]),
  },
  {
    name: "create_ticket",
    description:
      "Create one support ticket after the customer has actually reported a trackable issue and the subject and description accurately capture their stated facts and requested resolution. Do not use for product questions or order placement. Ticket creation does not mean resolution or human transfer.",
    parameters: parameters(
      {
        subject: string,
        description: string,
        category: string,
        subcategory: string,
        priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
        severity: {
          type: "string",
          enum: ["low", "normal", "high", "critical"],
        },
        expectedResolution: string,
        aiSummary: string,
        followUpRequired: { type: "boolean" },
      },
      ["subject", "description"],
    ),
  },
  {
    name: "get_ticket",
    description:
      "SUPPORT ONLY: Check a complaint or support ticket for the caller. Never use this for an order, product, cart, or delivery-order status. Use ticketId when provided. If the caller does not know it, ask for their full name and phone number, then provide customerName and phone to find their recent tickets. Never guess a ticket number.",
    parameters: parameters({
      ticketId: string,
      customerName: string,
      phone: string,
    }),
  },
  {
    name: "get_order_status",
    description:
      "ORDERS ONLY: Check the status and details of an existing product order. Never use this for a complaint, issue, support ticket, refund complaint, or service problem. Use the verified caller phone when available; otherwise ask for the customer's phone number. Ask for the full name only if identity needs confirmation. Use orderId only when supplied; never guess an order number.",
    parameters: parameters({
      orderId: string,
      customerName: string,
      phone: string,
    }),
  },
  {
    name: "get_customer",
    description:
      "Read the organization-scoped customer associated with this verified conversation. Use only when current customer data is needed; never use another customer's identifier.",
    parameters: parameters({}),
  },
  {
    name: "update_customer",
    description:
      "Update only customer details explicitly stated or corrected by the customer on this call. Never infer, overwrite, or manufacture missing profile data.",
    parameters: parameters({ name: string, email: string, notes: string }),
  },
  {
    name: "get_product",
    description:
      "Look up the organization's approved active product information when the caller identifies a product. Do not guess a product name.",
    parameters: parameters({ productName: string }),
  },
  {
    name: "search_products",
    description:
      "Search the company's active product catalog. Call with an empty query when the caller asks what products are available or wants to place an order without naming a product.",
    parameters: parameters({ query: string }),
  },
  {
    name: "add_to_cart",
    description:
      "Add an active catalog item only after the customer clearly requests that exact item and the quantity is known. If the item is ambiguous, search or clarify first. A product question or expression of interest alone is not permission to add it.",
    parameters: parameters(
      {
        sku: {
          type: "string",
          description:
            "Product SKU or item name (e.g. PIZZA-MARG-01, PIZZA-PEPP-07, margherita, pepperoni)",
        },
        productName: {
          type: "string",
          description:
            "Name of the pizza or item (e.g. Margherita Classic Pizza, Farmhouse, Pepperoni Feast)",
        },
        quantity: {
          type: "number",
          description: "Number of pizzas or items to add (default 1)",
        },
      },
      [],
    ),
  },
  {
    name: "remove_from_cart",
    description: "Remove or reduce a product from the caller's active cart",
    parameters: parameters({ sku: string, quantity: { type: "number" } }, [
      "sku",
    ]),
  },
  {
    name: "get_cart",
    description: "Read the caller's active cart and totals",
    parameters: parameters({}),
  },
  {
    name: "confirm_order",
    description:
      "Finalize exactly one order only after the cart is verified, all required customer/delivery/payment fields are known, the full order is read back, and the customer explicitly confirms that summary immediately before this call. Never treat an earlier or unrelated yes as confirmation.",
    parameters: parameters(
      {
        customerName: string,
        customerPhone: string,
        deliveryAddress: string,
        paymentMethod: string,
        confirmationSummary: string,
        customerConfirmed: { type: "boolean" },
        notes: string,
      },
      [
        "customerName",
        "customerPhone",
        "deliveryAddress",
        "paymentMethod",
        "customerConfirmed",
      ],
    ),
  },
  {
    name: "cancel_order",
    description:
      "Cancel the caller's active cart or a previous eligible order. Use orderId when the customer provides an order number; never cancel another customer's order.",
    parameters: parameters({ orderId: string, reason: string }),
  },
  {
    name: "create_lead",
    description:
      "Record the final sales disposition only when the conversation contains direct customer evidence for it. Put that evidence in notes. A greeting, language response, product question, silence, or bare yes without a matching immediately preceding sales question is not interest or conversion.",
    parameters: parameters(
      { status: string, interestLevel: string, notes: string },
      ["status"],
    ),
  },
  {
    name: "schedule_callback",
    description:
      "Record a callback only after the customer explicitly requests or accepts a specific future date/time and timezone. This does not reserve an external calendar slot.",
    parameters: parameters(
      { scheduledAt: string, timezone: string, notes: string },
      ["scheduledAt"],
    ),
  },
  {
    name: "transfer_to_human",
    description:
      "Request a real configured live human handoff. Never use this to compensate for a missing or failed ticket/order tool. Report a transfer only when handedOff=true.",
    parameters: parameters({ reason: string }, ["reason"]),
  },
  {
    name: "end_call",
    description:
      "End the call only after the customer asks to end or the active workflow is complete and a brief spoken closing has been delivered. Use the actual supported outcome; never use this to hide a failed action.",
    parameters: parameters({
      reason: string,
      outcome: { type: "string", enum: [...CALL_OUTCOMES] },
    }),
  },
  {
    name: "mark_do_not_call",
    description: "Record the customer's request to stop future sales calls",
    parameters: parameters({ reason: string }),
  },
  {
    name: "record_answer",
    description:
      "Save an answer to a configured question. Include the customer's exact words as evidence and use the configured answer type.",
    parameters: parameters(
      {
        key: string,
        value: {
          anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }],
        },
        rawText: string,
      },
      ["key", "value", "rawText"],
    ),
  },
  {
    name: "send_whatsapp",
    description:
      "Send one organization-scoped WhatsApp message only after the customer explicitly agrees to receive it. For products, first retrieve the exact active products and pass their IDs; include images only when requested or campaign-configured. Use the verified caller phone unless the customer explicitly confirms another number. Do not repeat after an uncertain result. QUEUED is not delivery proof.",
    parameters: parameters(
      {
        language: { type: "string", description: "Selected conversation language code for the approved template." },
        body: string,
        phone: string,
        orderId: string,
        ticketId: string,
        productIds: { type: "array", items: { type: "string" }, maxItems: 25 },
        productNames: {
          type: "array",
          items: { type: "string" },
          maxItems: 25,
        },
        includeProductImages: { type: "boolean" },
        templateName: string,
        templateVariables: { type: "array", items: { type: "string" } },
        customerConsented: { type: "boolean" },
      },
      ["body", "customerConsented"],
    ),
  },
];
