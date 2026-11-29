export type WhatsAppTemplateParameters = {
  format: "NAMED" | "POSITIONAL";
  names: string[];
};

/**
 * Meta supports either named placeholders (`{{customer_name}}`) or positional
 * placeholders (`{{1}}`) in a template body. Mixing both formats is invalid.
 */
export function parseWhatsAppTemplateParameters(
  body: string,
): WhatsAppTemplateParameters {
  const named = Array.from(
    body.matchAll(/\{\{([a-z][a-z0-9_]*)\}\}/gi),
    (match) => match[1]!.toLowerCase(),
  );
  let highestPosition = 0;
  for (const match of body.matchAll(/\{\{(\d+)\}\}/g)) {
    highestPosition = Math.max(highestPosition, Number(match[1]));
  }
  if (named.length && highestPosition) {
    throw new Error(
      "WhatsApp templates cannot mix named and positional parameters",
    );
  }
  if (named.length) {
    return { format: "NAMED", names: Array.from(new Set(named)) };
  }
  return {
    format: "POSITIONAL",
    names: Array.from({ length: highestPosition }, (_, index) =>
      String(index + 1),
    ),
  };
}

export function isCustomerNameTemplateParameter(name: string): boolean {
  return ["customer_name", "customer", "contact_name", "user_name", "name"].includes(
    name.toLowerCase(),
  );
}

export function replaceCustomerNamePlaceholder(
  value: string,
  customerName: string,
): string {
  return value.replace(
    /\{\{?(?:customer_name|customer|contact_name|user_name)\}?\}/gi,
    customerName,
  );
}
