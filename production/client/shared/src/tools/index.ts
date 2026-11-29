import { z } from "zod";
import { CALL_OUTCOMES } from "../constants/index.js";

export const toolInputSchemas = {
  route_to_agent: z.object({ agentId: z.string().uuid(), reason: z.string().trim().min(1).max(500) }),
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
    customerName: z.string().trim().min(1).optional(),
    customerPhone: z.string().trim().min(7).optional(),
    deliveryAddress: z.string().trim().min(1).optional(),
    paymentMethod: z.string().trim().min(1).optional(),
    confirmationSummary: z.string().optional(),
    customerConfirmed: z.boolean().optional(),
    notes: z.string().optional(),
  }),
  cancel_order: z.object({
    orderId: z.string().trim().min(1).max(64).optional(),
    reason: z.string().optional(),
  }),
  create_lead: z.object({
    contactId: z.string().uuid().optional(),
    status: z.enum(["interested", "qualified", "not_interested", "declined", "callback_requested", "callback", "appointment_booked", "converted", "do_not_call", "dnc", "wrong_number"]),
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
    priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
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
const parameters = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
});
export const AGENT_TOOLS: {
  name: ToolName;
  description: string;
  parameters: Record<string, unknown>;
}[] = [
  { name: "route_to_agent", description: "Switch to an eligible specialist from the organization routing directory when the caller requests its specialty. Keep the caller language and conversation context. Use only an agentId from that directory; never invent one.", parameters: parameters({ agentId: string, reason: string }, ["agentId", "reason"]) },
  {
    name: "create_ticket",
    description:
      "Create a support ticket for this customer and return its reference. Ticket creation does not mean the issue is resolved.",
    parameters: parameters(
      {
        subject: string,
        description: string,
        category: string,
        priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
      },
      ["subject", "description"],
    ),
  },
  {
    name: "get_ticket",
    description:
      "SUPPORT ONLY: Check a complaint or support ticket for the caller. Never use this for an order, product, cart, or delivery-order status. Use ticketId when provided. If the caller does not know it, ask for their full name and phone number, then provide customerName and phone to find their recent tickets. Never guess a ticket number.",
    parameters: parameters({ ticketId: string, customerName: string, phone: string }),
  },
  {
    name: "get_order_status",
    description:
      "ORDERS ONLY: Check the status and details of an existing product order. Never use this for a complaint, issue, support ticket, refund complaint, or service problem. Use the verified caller phone when available; otherwise ask for the customer's phone number. Ask for the full name only if identity needs confirmation. Use orderId only when supplied; never guess an order number.",
    parameters: parameters({ orderId: string, customerName: string, phone: string }),
  },
  {
    name: "get_customer",
    description: "Look up the customer associated with this conversation",
    parameters: parameters({}),
  },
  {
    name: "update_customer",
    description: "Update confirmed details for the customer on this call",
    parameters: parameters({ name: string, email: string, notes: string }),
  },
  {
    name: "get_product",
    description: "Look up the company's approved product information",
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
      "MANDATORY: Call this tool IMMEDIATELY whenever the caller wants to order, buy, or add any item to their cart. Pass the sku or productName and quantity.",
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
    parameters: parameters({ sku: string, quantity: { type: "number" } }, ["sku"]),
  },
  {
    name: "get_cart",
    description: "Read the caller's active cart and totals",
    parameters: parameters({}),
  },
  {
    name: "confirm_order",
    description:
      "MANDATORY: Finalize and place the customer's order in the system so it appears in the company dashboard. Collect delivery address and payment method.",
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
    description: "Record the customer's explicit sales disposition. Required status: interested, not_interested, callback_requested, appointment_booked, converted, do_not_call, or wrong_number. Language selection or a bare yes is not sales interest.",
    parameters: parameters({ status: string, interestLevel: string, notes: string }, ["status"]),
  },
  {
    name: "schedule_callback",
    description:
      "Record an agreed callback request; this does not reserve an external calendar slot",
    parameters: parameters({ scheduledAt: string, timezone: string, notes: string }, [
      "scheduledAt",
    ]),
  },
  {
    name: "transfer_to_human",
    description: "Request a human handoff; only report success if the action confirms it",
    parameters: parameters({ reason: string }, ["reason"]),
  },
  {
    name: "end_call",
    description: "End the conversation with its actual outcome",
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
        value: { anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }] },
        rawText: string,
      },
      ["key", "value", "rawText"],
    ),
  },
  {
    name: "send_whatsapp",
    description:
      "Send the verified customer a WhatsApp message. For product details, first use search_products/get_product, then pass the returned product IDs in productIds and set includeProductImages=true when the customer asked for images. Ask for explicit permission first and pass customerConsented=true only after the customer agrees. Use the verified caller phone unless a phone is explicitly confirmed. The result is queued, not proof of delivery.",
    parameters: parameters(
      { body: string, phone: string, orderId: string, ticketId: string, productIds: { type: "array", items: { type: "string" }, maxItems: 25 }, productNames: { type: "array", items: { type: "string" }, maxItems: 25 }, includeProductImages: { type: "boolean" }, templateName: string, templateVariables: { type: "array", items: { type: "string" } }, customerConsented: { type: "boolean" } },
      ["body", "customerConsented"],
    ),
  },
];
