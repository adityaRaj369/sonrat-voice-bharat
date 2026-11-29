export type SupportRequestIntent = "support" | "commerce" | "unknown";

const SUPPORT_TERMS = [
  "complaint",
  "problem",
  "issue",
  "not working",
  "refund",
  "wrong",
  "failed",
  "payment",
  "charged",
  "ticket",
  "broken",
  "error",
  "support",
  "not received",
  "didn't receive",
  "did not receive",
];

const COMMERCE_TERMS = [
  "order",
  "product",
  "catalog",
  "price",
  "buy",
  "purchase",
  "cart",
  "sku",
  "delivery",
];

function includesTerm(text: string, terms: readonly string[]) {
  return terms.some((term) => text.includes(term));
}

/**
 * Shared guard for the live voice workflow and ticket recovery path.
 * Support language wins only when the caller describes a problem; the word
 * "order" by itself is commerce language and must never create a ticket.
 */
export function classifySupportRequest(text: string): SupportRequestIntent {
  const value = text.trim().toLowerCase();
  if (!value) return "unknown";

  const support = includesTerm(value, SUPPORT_TERMS);
  const commerce = includesTerm(value, COMMERCE_TERMS);

  if (support) return "support";
  if (commerce) return "commerce";
  return "unknown";
}

export function isSupportRequest(text: string) {
  return classifySupportRequest(text) === "support";
}

export function isCommerceRequest(text: string) {
  return classifySupportRequest(text) === "commerce";
}
