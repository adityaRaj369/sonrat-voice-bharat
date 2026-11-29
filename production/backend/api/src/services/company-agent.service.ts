import { db } from "@sonrat/database";
import type { Prisma } from "@sonrat/database";
import {
  addOrderItemSchema,
  createCompanyOrderSchema,
  createCompanyProductSchema,
  NotFoundError,
  normalizePhone,
  updateCompanyOrderSchema,
  updateCompanyProductSchema,
  ValidationError,
} from "@sonrat/shared";
import { cursorWhere, paginateByCreatedAt } from "../lib/pagination.js";
import { AuditService } from "./audit.service.js";
import { whatsappService } from "./whatsapp.service.js";
import { logger } from "../lib/logger.js";
import { getStorage } from "../lib/storage.js";
import { randomUUID } from "node:crypto";

const orderInclude = {
  items: { orderBy: { createdAt: "asc" as const } },
  contact: true,
  call: true,
};

function phoneDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const e164 = normalizePhone(phone).e164;
  return e164 ? e164.replace(/\D/g, "").slice(-10) : null;
}

function phoneFromCallMetadata(metadata: Prisma.JsonValue | null | undefined): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const record = metadata as Record<string, unknown>;
  for (const key of ["callerPhone", "customerPhone", "fromPhone", "recipientPhone", "toPhone"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function firstValidPhone(
  candidates: Array<string | null | undefined>,
): string | null {
  for (const candidate of candidates) {
    if (!candidate?.trim()) continue;
    const normalized = normalizePhone(candidate.trim());
    if (normalized.valid && normalized.e164) return normalized.e164;
  }
  return null;
}

function resolveOrderPhone(order: {
  customerPhone?: string | null;
  contact?: { normalizedPhone?: string | null; rawPhone?: string | null } | null;
  call?: { metadata?: Prisma.JsonValue | null } | null;
}): string | null {
  // A valid, explicitly collected checkout number is the intended recipient.
  // If legacy/model data contains a placeholder such as "verified", fall back
  // to the linked contact or call instead of dropping the notification.
  return firstValidPhone([
    order.customerPhone,
    order.contact?.normalizedPhone,
    order.contact?.rawPhone,
    phoneFromCallMetadata(order.call?.metadata),
  ]);
}

function withResolvedOrderPhone<T extends Parameters<typeof resolveOrderPhone>[0]>(order: T) {
  return { ...order, customerPhone: resolveOrderPhone(order) };
}

function shouldNotifyOrderStatus(status: string): boolean {
  return ["confirmed", "preparing", "prepared", "processing", "shipped", "out_for_delivery", "delivered", "cancelled"].includes(status.toLowerCase());
}

export class CompanyAgentService {
  constructor(private readonly audit = new AuditService()) {}

  private async withProductImageUrl<T extends { imageUrl: string | null; imageStorageKey: string | null }>(product: T) {
    if (!product.imageStorageKey) return product;
    try {
      const signedUrl = await getStorage().getSignedUrl?.(product.imageStorageKey, 300);
      return { ...product, imageUrl: signedUrl ?? product.imageUrl };
    } catch (error) {
      logger.warn("company_product_image_url_failed", {
        product_id: "id" in product ? String(product.id) : undefined,
        error: error instanceof Error ? error.message : String(error),
      });
      // A temporary signer/IAM problem must not make the complete product
      // catalog unavailable. Return the persisted fallback URL when present.
      return product;
    }
  }
  async listProducts(
    organizationId: string,
    query: {
      cursor?: string;
      limit: number;
      search?: string;
      agentId?: string;
      activeOnly?: boolean;
    },
  ) {
    const filters: Prisma.CompanyProductWhereInput[] = [];
    if (query.agentId) {
      filters.push({ OR: [{ agentId: query.agentId }, { agentId: null }] });
    }
    if (query.search) {
      filters.push({
        OR: [
          { name: { contains: query.search, mode: "insensitive" } },
          { sku: { contains: query.search, mode: "insensitive" } },
          { category: { contains: query.search, mode: "insensitive" } },
        ],
      });
    }
    const cursor = cursorWhere(query.cursor);
    if (cursor) filters.push(cursor);
    const rows = await db.companyProduct.findMany({
      where: {
        organizationId,
        ...(query.activeOnly === false ? {} : { isActive: true }),
        ...(filters.length ? { AND: filters } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
    });
    const page = paginateByCreatedAt(rows, query.limit);
    return { ...page, items: await Promise.all(page.items.map((row) => this.withProductImageUrl(row))) };
  }

  async createProduct(
    organizationId: string,
    input: unknown,
    actorUserId: string | null = null,
  ) {
    const data = createCompanyProductSchema.parse(input);
    if (
      data.agentId &&
      !(await db.agent.findFirst({
        where: { id: data.agentId, organizationId, deletedAt: null },
      }))
    ) {
      throw new NotFoundError("Agent");
    }
    const duplicateSku = await db.companyProduct.findFirst({
      where: { organizationId, sku: data.sku },
      select: { id: true },
    });
    if (duplicateSku) {
      throw new ValidationError(`SKU ${data.sku} already exists in this catalog`);
    }
    const product = await db.companyProduct.create({
      data: {
        organizationId,
        ...data,
        imageUrl: data.imageUrl || null,
        description: data.description || null,
        metadata: data.metadata as object,
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "company_agent.product.create",
      resource: "company_product",
      resourceId: product.id,
      after: product,
    });
    return this.withProductImageUrl(product);
  }

  async updateProduct(
    organizationId: string,
    id: string,
    input: unknown,
    actorUserId: string | null = null,
  ) {
    const data = updateCompanyProductSchema.parse(input);
    const existing = await db.companyProduct.findFirst({ where: { id, organizationId } });
    if (!existing) throw new NotFoundError("Product");
    if (data.sku && data.sku !== existing.sku) {
      const duplicateSku = await db.companyProduct.findFirst({
        where: { organizationId, sku: data.sku, id: { not: id } },
        select: { id: true },
      });
      if (duplicateSku) {
        throw new ValidationError(`SKU ${data.sku} already exists in this catalog`);
      }
    }
    const product = await db.companyProduct.update({
      where: { id },
      data: {
        ...data,
        imageUrl: data.imageUrl === undefined ? undefined : data.imageUrl || null,
        description:
          data.description === undefined ? undefined : data.description || null,
        metadata: data.metadata === undefined ? undefined : (data.metadata as object),
      },
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "company_agent.product.update",
      resource: "company_product",
      resourceId: id,
      before: existing,
      after: product,
    });
    return this.withProductImageUrl(product);
  }

  async uploadProductImage(
    organizationId: string,
    id: string,
    file: { body: Buffer; contentType: string; fileName: string; size: number },
    actorUserId: string | null = null,
  ) {
    const existing = await db.companyProduct.findFirst({ where: { id, organizationId } });
    if (!existing) throw new NotFoundError("Product");

    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowedTypes.has(file.contentType)) {
      throw new ValidationError("Product image must be JPEG, PNG, or WebP");
    }
    const maxBytes = Number(process.env.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024);
    if (!Number.isFinite(file.size) || file.size <= 0 || file.size > maxBytes) {
      throw new ValidationError(`Product image must be between 1 byte and ${maxBytes} bytes`);
    }

    const extension = file.contentType.split("/")[1] === "jpeg" ? "jpg" : file.contentType.split("/")[1];
    const key = `organizations/${organizationId}/products/${id}/${randomUUID()}.${extension}`;
    await getStorage().putObject({
      key,
      body: file.body,
      contentType: file.contentType,
      metadata: { originalFileName: file.fileName.slice(0, 120) },
    });

    const product = await db.companyProduct.update({
      where: { id },
      data: { imageStorageKey: key },
    });
    if (existing.imageStorageKey && existing.imageStorageKey !== key) {
      await getStorage().deleteObject(existing.imageStorageKey).catch(() => undefined);
    }
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "company_agent.product.image_upload",
      resource: "company_product",
      resourceId: id,
      before: existing,
      after: product,
    });
    return this.withProductImageUrl(product);
  }

  async removeProduct(
    organizationId: string,
    id: string,
    actorUserId: string | null = null,
  ) {
    const existing = await db.companyProduct.findFirst({
      where: { id, organizationId },
    });
    if (!existing) throw new NotFoundError("Product");
    await db.companyProduct.delete({ where: { id: existing.id } });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "company_agent.product.delete",
      resource: "company_product",
      resourceId: id,
      before: existing,
    });
    return { ok: true as const };
  }

  async listOrders(
    organizationId: string,
    query: {
      cursor?: string;
      limit: number;
      search?: string;
      status?: string;
      agentId?: string;
    },
  ) {
    const rows = await db.companyOrder.findMany({
      where: {
        organizationId,
        ...(query.status ? { status: query.status } : { status: { not: "cart" } }),
        ...(query.agentId ? { agentId: query.agentId } : {}),
        ...(query.search
          ? {
              OR: [
                {
                  customerName: { contains: query.search, mode: "insensitive" as const },
                },
                {
                  customerPhone: { contains: query.search, mode: "insensitive" as const },
                },
                {
                  deliveryAddress: {
                    contains: query.search,
                    mode: "insensitive" as const,
                  },
                },
              ],
            }
          : {}),
        ...(cursorWhere(query.cursor) ?? {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      include: orderInclude,
    });
    const page = paginateByCreatedAt(rows, query.limit);
    return { ...page, items: page.items.map(withResolvedOrderPhone) };
  }

  async getOrder(organizationId: string, id: string) {
    const order = await db.companyOrder.findFirst({
      where: { id, organizationId },
      include: orderInclude,
    });
    if (!order) throw new NotFoundError("Order");
    return withResolvedOrderPhone(order);
  }

  async createOrder(
    organizationId: string,
    input: unknown,
    idempotencyKey?: string,
    actorUserId: string | null = null,
  ) {
    const data = createCompanyOrderSchema.parse(input);
    if ((data.status ?? "cart") !== "cart") {
      const required = [data.customerName, data.customerPhone, data.deliveryAddress, data.paymentMethod];
      if (required.some((value) => !value?.trim()) || !data.items.length) {
        throw new ValidationError("A placed order requires customer name, phone, delivery address, payment method, and at least one item");
      }
    }
    const order = await db.companyOrder.create({
      data: {
        organizationId,
        agentId: data.agentId ?? null,
        contactId: data.contactId ?? null,
        callId: data.callId ?? null,
        status: data.status ?? "cart",
        customerName: data.customerName ?? null,
        customerPhone: data.customerPhone ?? null,
        customerPhoneDigits: phoneDigits(data.customerPhone),
        deliveryAddress: data.deliveryAddress ?? null,
        paymentMethod: data.paymentMethod ?? null,
        notes: data.notes ?? null,
        metadata: (data.metadata ?? {}) as object,
        idempotencyKey,
      },
      include: orderInclude,
    });
    try {
      for (const item of data.items) {
        await this.addItem(organizationId, order.id, item, actorUserId, false);
      }
    } catch (error) {
      // A partially-created multi-item cart must never remain visible after a
      // later item fails validation. Order items cascade with the cart.
      await db.companyOrder.deleteMany({ where: { id: order.id, organizationId } });
      throw error;
    }
    const result = await this.getOrder(organizationId, order.id);
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "company_agent.order.create",
      resource: "company_order",
      resourceId: result.id,
      metadata: { idempotencyKey },
      after: result,
    });
    if (shouldNotifyOrderStatus(result.status)) void whatsappService.notifyOrder(organizationId, {
      phone: resolveOrderPhone(result),
      orderId: result.id,
      status: result.status,
      customerName: result.customerName,
      totalMinor: result.totalMinor,
      currency: result.currency,
      agentId: result.agentId,
    }).catch((err) => {
      logger.warn("whatsapp_order_notify_background_failed", { organization_id: organizationId, order_id: result.id, error: err instanceof Error ? err.message : String(err) });
    });
    return result;
  }

  async updateOrder(
    organizationId: string,
    id: string,
    input: unknown,
    actorUserId: string | null = null,
  ) {
    const data = updateCompanyOrderSchema.parse(input);
    const existing = await this.getOrder(organizationId, id);
    const nextStatus = data.status ?? existing.status;
    if (nextStatus !== "cart") {
      const required = [
        data.customerName === undefined ? existing.customerName : data.customerName,
        data.customerPhone === undefined ? existing.customerPhone : data.customerPhone,
        data.deliveryAddress === undefined ? existing.deliveryAddress : data.deliveryAddress,
        data.paymentMethod === undefined ? existing.paymentMethod : data.paymentMethod,
      ];
      if (required.some((value) => !value?.trim()) || !existing.items.length) {
        throw new ValidationError("A placed order requires customer name, phone, delivery address, payment method, and at least one item");
      }
    }
    const order = await db.companyOrder.update({
      where: { id },
      data: {
        ...data,
        ...(data.customerPhone !== undefined
          ? { customerPhoneDigits: phoneDigits(data.customerPhone) }
          : {}),
        metadata: data.metadata === undefined ? undefined : (data.metadata as object),
      },
      include: orderInclude,
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "company_agent.order.update",
      resource: "company_order",
      resourceId: id,
      before: existing,
      after: order,
    });
    let whatsappNotification: Awaited<ReturnType<typeof whatsappService.notifyOrder>> | null = null;
    if (order.status !== existing.status && shouldNotifyOrderStatus(order.status)) {
      whatsappNotification = await whatsappService.notifyOrder(organizationId, {
        phone: resolveOrderPhone(order),
        orderId: order.id,
        status: order.status,
        customerName: order.customerName,
        totalMinor: order.totalMinor,
        currency: order.currency,
        agentId: order.agentId,
      });
    }
    return { ...withResolvedOrderPhone(order), whatsappNotification };
  }

  async removeOrder(
    organizationId: string,
    id: string,
    actorUserId: string | null = null,
  ) {
    const existing = await db.companyOrder.findFirst({
      where: { id, organizationId },
    });
    if (!existing) throw new NotFoundError("Order");
    await db.companyOrder.delete({ where: { id: existing.id } });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "company_agent.order.delete",
      resource: "company_order",
      resourceId: id,
      before: existing,
    });
    return { ok: true as const };
  }

  async getOrCreateCart(input: {
    organizationId: string;
    agentId?: string | null;
    contactId?: string | null;
    callId?: string | null;
    actorUserId?: string | null;
  }) {
    const existing = await db.companyOrder.findFirst({
      where: {
        organizationId: input.organizationId,
        status: "cart",
        ...(input.callId ? { callId: input.callId } : {}),
        ...(input.contactId && !input.callId ? { contactId: input.contactId } : {}),
      },
      include: orderInclude,
      orderBy: { createdAt: "desc" },
    });
    if (existing) return existing;
    const cart = await db.companyOrder.create({
      data: {
        organizationId: input.organizationId,
        agentId: input.agentId ?? null,
        contactId: input.contactId ?? null,
        callId: input.callId ?? null,
        status: "cart",
      },
      include: orderInclude,
    });
    await this.audit.log({
      organizationId: input.organizationId,
      actorUserId: input.actorUserId ?? null,
      action: "company_agent.cart.create",
      resource: "company_order",
      resourceId: cart.id,
      after: cart,
    });
    return cart;
  }

  async addItem(
    organizationId: string,
    orderId: string,
    input: unknown,
    actorUserId: string | null = null,
    audit = true,
  ) {
    const data = addOrderItemSchema.parse(input);
    const order = await this.getOrder(organizationId, orderId);
    if (order.status !== "cart") {
      throw new ValidationError("Only an active cart can be changed");
    }
    const queryTerm = (data.sku || data.productName || data.name || "").trim();
    const exactProducts = await db.companyProduct.findMany({
      where: {
        organizationId,
        isActive: true,
        ...(data.productId
          ? { id: data.productId }
          : queryTerm
            ? {
                OR: [
                  { sku: { equals: queryTerm, mode: "insensitive" } },
                  { name: { equals: queryTerm, mode: "insensitive" } },
                ],
              }
            : {}),
      },
      take: 2,
    });
    let product = exactProducts[0] ?? null;
    if (!product && queryTerm) {
      const partialProducts = await db.companyProduct.findMany({
        where: {
          organizationId,
          isActive: true,
          OR: [
            { name: { contains: queryTerm, mode: "insensitive" } },
            { category: { contains: queryTerm, mode: "insensitive" } },
            { description: { contains: queryTerm, mode: "insensitive" } },
          ],
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: 6,
      });
      if (partialProducts.length > 1) {
        throw new ValidationError(
          `More than one product matches "${queryTerm}". Ask the customer to choose: ${partialProducts
            .slice(0, 5)
            .map((item) => `${item.name} (${item.sku})`)
            .join(", ")}`,
        );
      }
      product = partialProducts[0] ?? null;
    }
    if (!product) throw new NotFoundError("Product");
    const existingItem = order.items.find((item) => item.sku === product.sku);
    const requestedTotal = (existingItem?.quantity ?? 0) + data.quantity;
    if (product.stock < requestedTotal) {
      throw new ValidationError("Requested quantity is not available");
    }
    await db.companyOrderItem.upsert({
      where: { orderId_sku: { orderId, sku: product.sku } },
      create: {
        orderId,
        productId: product.id,
        sku: product.sku,
        name: product.name,
        quantity: data.quantity,
        unitMinor: product.priceMinor,
        currency: product.currency,
      },
      update: { quantity: { increment: data.quantity } },
    });
    const result = await this.recalculateOrder(organizationId, orderId);
    if (audit)
      await this.audit.log({
        organizationId,
        actorUserId,
        action: "company_agent.order_item.add",
        resource: "company_order",
        resourceId: orderId,
        metadata: { sku: product.sku, quantity: data.quantity },
        after: result,
      });
    return result;
  }

  async removeItem(
    organizationId: string,
    orderId: string,
    input: { sku: string; quantity?: number },
    actorUserId: string | null = null,
  ) {
    const order = await this.getOrder(organizationId, orderId);
    if (order.status !== "cart") {
      throw new ValidationError("Only an active cart can be changed");
    }
    const existing = order.items.find((item) => item.sku === input.sku);
    if (!existing) throw new NotFoundError("Order item");
    if (!input.quantity || input.quantity >= existing.quantity) {
      await db.companyOrderItem.delete({ where: { id: existing.id } });
    } else {
      await db.companyOrderItem.update({
        where: { id: existing.id },
        data: { quantity: { decrement: input.quantity } },
      });
    }
    const result = await this.recalculateOrder(organizationId, orderId);
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "company_agent.order_item.remove",
      resource: "company_order",
      resourceId: orderId,
      metadata: input,
      after: result,
    });
    return result;
  }

  async confirmOrder(
    organizationId: string,
    orderId: string,
    input: {
      customerName?: string;
      customerPhone?: string;
      deliveryAddress?: string;
      paymentMethod?: string;
      confirmationSummary?: string;
      notes?: string;
    },
    actorUserId: string | null = null,
  ) {
    const order = await this.getOrder(organizationId, orderId);
    if (order.status !== "cart") {
      throw new ValidationError("Only an active cart can be confirmed");
    }
    if (!order.items.length) throw new ValidationError("Cart is empty");
    const customerName = input.customerName?.trim() || order.customerName;
    const customerPhone = firstValidPhone([
      input.customerPhone,
      order.customerPhone,
      order.contact?.normalizedPhone,
      order.contact?.rawPhone,
      phoneFromCallMetadata(order.call?.metadata),
    ]);
    const deliveryAddress = input.deliveryAddress?.trim() || order.deliveryAddress;
    const paymentMethod = input.paymentMethod?.trim() || order.paymentMethod;
    const confirmationSummary = input.confirmationSummary?.trim();
    const missing = [
      ["customer name", customerName],
      ["customer phone", customerPhone],
      ["delivery address", deliveryAddress],
      ["payment method", paymentMethod],
    ]
      .filter(([, value]) => !value)
      .map(([label]) => label);
    if (missing.length) {
      throw new ValidationError(
        `Collect ${missing.join(", ")} before confirming the order`,
      );
    }
    const normalizedPhone = normalizePhone(customerPhone!);
    if (!normalizedPhone.valid || !normalizedPhone.e164) {
      throw new ValidationError("Collect a valid customer phone number before confirming the order");
    }
    if (deliveryAddress!.trim().length < 10) {
      throw new ValidationError("Collect the complete delivery address before confirming the order");
    }
    if (!confirmationSummary || confirmationSummary.length < 20) {
      throw new ValidationError("Read back the complete order and collect explicit confirmation before placing it");
    }
    const result = await db.$transaction(async (tx) => {
      const claimed = await tx.companyOrder.updateMany({
        where: { id: orderId, organizationId, status: "cart", updatedAt: order.updatedAt },
        data: { status: "confirmed" },
      });
      if (claimed.count !== 1) throw new ValidationError("This order changed; retrieve the current cart before confirming");
      for (const item of order.items) {
        const changed = await tx.companyProduct.updateMany({
          where: {
            id: item.productId ?? "",
            organizationId,
            stock: { gte: item.quantity },
          },
          data: { stock: { decrement: item.quantity } },
        });
        if (changed.count !== 1) {
          throw new ValidationError(`${item.name} is no longer available`);
        }
      }
      return tx.companyOrder.update({
        where: { id: orderId },
        data: {
          status: "confirmed",
          customerName,
          customerPhone: normalizedPhone.e164,
          customerPhoneDigits: phoneDigits(normalizedPhone.e164),
          deliveryAddress,
          paymentMethod,
          notes: input.notes ?? order.notes,
          metadata: confirmationSummary
            ? {
                ...((order.metadata as Record<string, unknown> | null) ?? {}),
                confirmation: {
                  confirmationSummary,
                  confirmedAt: new Date().toISOString(),
                },
              }
            : undefined,
        },
        include: orderInclude,
      });
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "company_agent.order.confirm",
      resource: "company_order",
      resourceId: orderId,
      before: order,
      after: result,
    });
    void whatsappService.notifyOrder(organizationId, {
      phone: resolveOrderPhone(result),
      orderId: result.id,
      status: result.status,
      customerName: result.customerName,
      totalMinor: result.totalMinor,
      currency: result.currency,
      agentId: result.agentId,
    }).catch((err) => {
      logger.warn("whatsapp_order_notify_background_failed", { organization_id: organizationId, order_id: result.id, error: err instanceof Error ? err.message : String(err) });
    });
    return result;
  }

  async cancelOrder(
    organizationId: string,
    orderId: string,
    reason?: string,
    actorUserId: string | null = null,
  ) {
    const existing = await this.getOrder(organizationId, orderId);
    if (existing.status === "cancelled") return existing;
    if (!["cart", "confirmed", "preparing", "prepared", "processing", "out_for_delivery"].includes(existing.status)) {
      throw new ValidationError(`An order in ${existing.status} status cannot be cancelled`);
    }
    const result = await db.$transaction(async (tx) => {
      const claimed = await tx.companyOrder.updateMany({
        where: { id: orderId, organizationId, status: existing.status, updatedAt: existing.updatedAt },
        data: { status: "cancelled" },
      });
      if (claimed.count !== 1) throw new ValidationError("This order changed; retrieve its current status before cancelling");
      if (["confirmed", "preparing", "prepared", "processing", "out_for_delivery"].includes(existing.status)) {
        for (const item of existing.items) {
          if (!item.productId) continue;
          await tx.companyProduct.updateMany({
            where: { id: item.productId, organizationId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }
      return tx.companyOrder.update({
        where: { id: orderId },
        data: {
          status: "cancelled",
          notes: reason ?? existing.notes,
          metadata: {
            ...((existing.metadata as Record<string, unknown> | null) ?? {}),
            cancellation: { reason: reason ?? null, cancelledAt: new Date().toISOString() },
          },
        },
        include: orderInclude,
      });
    });
    await this.audit.log({
      organizationId,
      actorUserId,
      action: "company_agent.order.cancel",
      resource: "company_order",
      resourceId: orderId,
      metadata: { reason: reason ?? null },
      before: existing,
      after: result,
    });
    void whatsappService.notifyOrder(organizationId, {
      phone: resolveOrderPhone(result),
      orderId: result.id,
      status: result.status,
      customerName: result.customerName,
      totalMinor: result.totalMinor,
      currency: result.currency,
      agentId: result.agentId,
    }).catch((err) => {
      logger.warn("whatsapp_order_notify_background_failed", { organization_id: organizationId, order_id: result.id, error: err instanceof Error ? err.message : String(err) });
    });
    return result;
  }

  private async recalculateOrder(organizationId: string, orderId: string) {
    const order = await this.getOrder(organizationId, orderId);
    const totalMinor = order.items.reduce(
      (sum, item) => sum + item.unitMinor * item.quantity,
      0,
    );
    return db.companyOrder.update({
      where: { id: orderId },
      data: { totalMinor, currency: order.items[0]?.currency ?? order.currency },
      include: orderInclude,
    });
  }
}
