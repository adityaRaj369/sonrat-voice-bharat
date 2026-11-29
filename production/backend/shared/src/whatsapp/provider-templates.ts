import { parseWhatsAppTemplateParameters } from "./templates.js";

export type WhatsAppProviderTemplateComponent = {
  type?: string;
  format?: string;
  text?: string;
  buttons?: Array<{ type?: string; text?: string; url?: string }>;
};

export type WhatsAppProviderTemplate = {
  id?: string;
  name?: string;
  status?: string;
  language?: string;
  category?: string;
  components?: WhatsAppProviderTemplateComponent[];
};

export type ResolvedWhatsAppTemplate = {
  name: string;
  language: string;
  body: string;
  parameterNames: string[];
  parameterFormat: "NAMED" | "POSITIONAL";
  hasImageHeader: boolean;
  dynamicUrlButtonIndex: number | null;
};

function normalized(value?: string | null): string {
  return value?.trim().toLowerCase() || "";
}

function describeTemplate(
  template: WhatsAppProviderTemplate,
): ResolvedWhatsAppTemplate | null {
  if (
    !template.name ||
    !template.language ||
    normalized(template.status) !== "approved"
  )
    return null;
  const body =
    template.components?.find(
      (component) => normalized(component.type) === "body",
    )?.text || "";
  if (!body.trim()) return null;
  let parameters;
  try {
    parameters = parseWhatsAppTemplateParameters(body);
  } catch {
    return null;
  }
  const header = template.components?.find(
    (component) => normalized(component.type) === "header",
  );
  const buttons = template.components?.find(
    (component) => normalized(component.type) === "buttons",
  )?.buttons;
  // The sender only resolves image headers and one dynamic URL button.
  // Do not select approved templates whose other mandatory fields cannot be
  // supplied: Meta would reject them even though the template is approved.
  if (
    header &&
    normalized(header.format) !== "image" &&
    !(normalized(header.format) === "text" && !/\{\{/.test(header.text || ""))
  )
    return null;
  if (
    template.components?.some(
      (component) =>
        !["header", "body", "footer", "buttons"].includes(
          normalized(component.type),
        ),
    )
  )
    return null;
  if (
    (buttons?.filter((button) => /\{\{/.test(button.url || "")).length ?? 0) > 1
  )
    return null;
  if (
    buttons?.some(
      (button) =>
        /\{\{/.test(button.url || "") && !/\{\{1\}\}/.test(button.url || ""),
    )
  )
    return null;
  if (buttons?.some(button => !["url", "quick_reply", "phone_number"].includes(normalized(button.type)))) return null;
  const dynamicUrlButtonIndex =
    buttons?.findIndex(
      (button) =>
        normalized(button.type) === "url" && /\{\{1\}\}/.test(button.url || ""),
    ) ?? -1;
  return {
    name: template.name,
    language: template.language,
    body,
    parameterNames: parameters.names,
    parameterFormat: parameters.format,
    hasImageHeader: normalized(header?.format) === "image",
    dynamicUrlButtonIndex:
      dynamicUrlButtonIndex >= 0 ? dynamicUrlButtonIndex : null,
  };
}

/** Select an approved template from Meta-declared capabilities, not its name. */
export function selectWhatsAppProviderTemplate(
  templates: WhatsAppProviderTemplate[],
  input: {
    configuredName?: string | null;
    kind: "generic" | "order" | "ticket" | "product";
    requireImageHeader?: boolean;
  },
): ResolvedWhatsAppTemplate | null {
  const candidates = templates
    .map((template) => ({ template, resolved: describeTemplate(template) }))
    .filter(
      (
        entry,
      ): entry is {
        template: WhatsAppProviderTemplate;
        resolved: ResolvedWhatsAppTemplate;
      } => Boolean(entry.resolved),
    )
    .filter(({ resolved }) => resolved.name.toLowerCase() !== "hello_world")
    .filter(
      ({ resolved }) => !input.requireImageHeader || resolved.hasImageHeader,
    );
  const keywords =
    input.kind === "product"
      ? /product|catalog|item|menu|offer|detail/
      : input.kind === "order"
        ? /order|purchase|confirm|status/
        : input.kind === "ticket"
          ? /ticket|support|case|issue|status/
          : /generic|message|notification|update/;
  const eligible = candidates.filter(({ resolved }) => {
    if (input.kind !== "product")
      return (
        keywords.test(normalized(resolved.name)) ||
        normalized(resolved.name) === normalized(input.configuredName)
      );
    if (
      resolved.parameterNames.some(
        (name) => !productTemplateField(resolved, name),
      )
    )
      return false;
    const content = normalized(resolved.name + " " + resolved.body);
    if (
      /order[_ ](?:confirmation|status)|ticket[_ ](?:update|status)|payment[_ ]receipt/.test(
        content,
      )
    )
      return false;
    return (
      /product|catalog|item|menu|property|listing|sku|उत्पाद/.test(content) ||
      normalized(resolved.name) === normalized(input.configuredName)
    );
  });
  eligible.sort((a, b) => {
    const score = (entry: (typeof candidates)[number]) => {
      const configured =
        input.configuredName &&
        normalized(entry.resolved.name) === normalized(input.configuredName)
          ? 1000
          : 0;
      const semantic = keywords.test(normalized(entry.resolved.name)) ? 200 : 0;
      const image = entry.resolved.hasImageHeader ? 100 : 0;
      const noDynamicUrl =
        entry.resolved.dynamicUrlButtonIndex === null ? 20 : 0;
      const utility =
        normalized(entry.template.category) === "utility" ? 10 : 0;
      return configured + semantic + image + noDynamicUrl + utility;
    };
    return score(b) - score(a);
  });
  return eligible[0]?.resolved ?? null;
}

function productTemplateField(
  template: ResolvedWhatsAppTemplate,
  name: string,
) {
  const key =
    template.parameterFormat === "NAMED"
      ? normalized(name)
      : (normalized(template.body.split(`{{${name}}}`)[0]).match(
          /(?:^|[\s.,;:])([a-z_]+)\s*[:=-]?\s*$/,
        )?.[1] ?? "");
  if (
    /^(?:hi|hello|dear|name|customer|contact|recipient|buyer)(?:_name)?$/.test(
      key,
    )
  )
    return "customerName";
  if (/^(?:product|item|property|listing|title)(?:_name|_title)?$/.test(key))
    return "productName";
  if (/^(?:product_)?(?:price|amount|cost|costs)$/.test(key)) return "price";
  if (/^(?:product_)?(?:description|details|features)$/.test(key))
    return "description";
  if (/^(?:message|summary|catalog|content|update)$/.test(key))
    return "summary";
  return null;
}

export function resolveProductTemplateValues(
  template: ResolvedWhatsAppTemplate,
  input: {
    customerName: string;
    productName: string;
    price: string;
    description: string;
    summary: string;
  },
): string[] {
  return template.parameterNames.map((name) => {
    const field = productTemplateField(template, name);
    if (!field)
      throw new Error(`Cannot resolve product template field ${name}`);
    return field === "description"
      ? input.description || input.summary
      : input[field];
  });
}
