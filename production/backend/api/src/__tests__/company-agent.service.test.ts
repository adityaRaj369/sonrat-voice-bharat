import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  orderFindFirst: vi.fn(),
  orderUpdate: vi.fn(),
  orderUpdateMany: vi.fn(),
  productFindMany: vi.fn(),
  productUpdateMany: vi.fn(),
  orderItemUpsert: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@sonrat/database", () => ({
  db: {
    companyOrder: {
      findFirst: mocks.orderFindFirst,
      update: mocks.orderUpdate,
    },
    companyProduct: {
      findMany: mocks.productFindMany,
    },
    companyOrderItem: {
      upsert: mocks.orderItemUpsert,
    },
    $transaction: mocks.transaction,
  },
}));

import { CompanyAgentService } from "../services/company-agent.service.js";

const organizationId = "00000000-0000-4000-8000-000000000001";
const otherOrganizationId = "00000000-0000-4000-8000-000000000002";
const orderId = "00000000-0000-4000-8000-000000000003";
const productId = "00000000-0000-4000-8000-000000000004";

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: orderId,
    organizationId,
    status: "cart",
    customerName: null,
    customerPhone: null,
    deliveryAddress: null,
    paymentMethod: null,
    notes: null,
    metadata: {},
    currency: "INR",
    items: [],
    contact: null,
    call: null,
    ...overrides,
  };
}

describe("CompanyAgentService order integrity", () => {
  const audit = { log: vi.fn() };
  const service = new CompanyAgentService(audit as never);

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.orderUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("never reads an order outside the requested organization", async () => {
    mocks.orderFindFirst.mockResolvedValue(null);

    await expect(service.getOrder(organizationId, orderId)).rejects.toThrow("Order");

    expect(mocks.orderFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: orderId, organizationId },
      }),
    );
    expect(mocks.orderFindFirst).not.toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: otherOrganizationId }),
      }),
    );
  });

  it("recovers the WhatsApp recipient from linked call metadata", async () => {
    mocks.orderFindFirst.mockResolvedValue(
      order({
        customerPhone: "",
        call: { metadata: { callerPhone: "+919876543210" } },
      }),
    );

    const result = await service.getOrder(organizationId, orderId);

    expect(result.customerPhone).toBe("+919876543210");
  });

  it("uses the verified conversation phone instead of invalid checkout text", async () => {
    mocks.orderFindFirst.mockResolvedValue(
      order({
        customerPhone: "verified",
        call: { metadata: { callerPhone: "918789681673" } },
      }),
    );

    const result = await service.getOrder(organizationId, orderId);

    expect(result.customerPhone).toBe("+918789681673");
  });

  it("keeps a valid explicitly collected checkout phone", async () => {
    mocks.orderFindFirst.mockResolvedValue(
      order({
        customerPhone: "9661048610",
        call: { metadata: { callerPhone: "+918789681673" } },
      }),
    );

    const result = await service.getOrder(organizationId, orderId);

    expect(result.customerPhone).toBe("+919661048610");
  });

  it("stops and asks the customer when a product name is ambiguous", async () => {
    mocks.orderFindFirst.mockResolvedValue(order());
    mocks.productFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: productId, name: "Classic Pizza", sku: "PIZZA-1" },
        { id: `${productId.slice(0, -1)}5`, name: "Cheese Pizza", sku: "PIZZA-2" },
      ]);

    await expect(
      service.addItem(organizationId, orderId, {
        productName: "pizza",
        quantity: 1,
      }),
    ).rejects.toThrow("More than one product matches");

    expect(mocks.orderItemUpsert).not.toHaveBeenCalled();
  });

  it("cannot confirm an order until all checkout details are present", async () => {
    mocks.orderFindFirst.mockResolvedValue(
      order({
        items: [
          {
            id: "item-1",
            productId,
            sku: "SKU-1",
            name: "Product",
            quantity: 1,
            unitMinor: 100,
          },
        ],
      }),
    );

    await expect(
      service.confirmOrder(organizationId, orderId, { customerName: "Asha" }),
    ).rejects.toThrow(
      "Collect customer phone, delivery address, payment method before confirming",
    );

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("restores stock when a confirmed order is cancelled", async () => {
    const confirmed = order({
      status: "confirmed",
      items: [
        {
          id: "item-1",
          productId,
          sku: "SKU-1",
          name: "Product",
          quantity: 2,
          unitMinor: 100,
        },
      ],
    });
    const cancelled = { ...confirmed, status: "cancelled" };
    mocks.orderFindFirst.mockResolvedValue(confirmed);
    mocks.productUpdateMany.mockResolvedValue({ count: 1 });
    mocks.orderUpdate.mockResolvedValue(cancelled);
    mocks.transaction.mockImplementation(async (fn) =>
      fn({
        companyProduct: { updateMany: mocks.productUpdateMany },
        companyOrder: { update: mocks.orderUpdate, updateMany: mocks.orderUpdateMany },
      }),
    );

    const result = await service.cancelOrder(
      organizationId,
      orderId,
      "Customer changed their mind",
    );

    expect(mocks.productUpdateMany).toHaveBeenCalledWith({
      where: { id: productId, organizationId },
      data: { stock: { increment: 2 } },
    });
    expect(mocks.orderUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: orderId },
        data: expect.objectContaining({ status: "cancelled" }),
      }),
    );
    expect(result.status).toBe("cancelled");
  });
  it("does not double-decrement inventory when a concurrent confirmation wins", async () => {
    mocks.orderFindFirst.mockResolvedValue(order({ customerName: "Asha", customerPhone: "+919000000000", deliveryAddress: "Full address in Delhi", paymentMethod: "cash", items: [{ productId, name: "Product", quantity: 1 }] }));
    mocks.orderUpdateMany.mockResolvedValue({ count: 0 });
    mocks.transaction.mockImplementation(async fn => fn({ companyOrder: { updateMany: mocks.orderUpdateMany }, companyProduct: { updateMany: mocks.productUpdateMany } }));
    await expect(service.confirmOrder(organizationId, orderId, { confirmationSummary: "One Product for Asha at the full Delhi address, payment by cash." })).rejects.toThrow("order changed");
    expect(mocks.productUpdateMany).not.toHaveBeenCalled();
  });
  it("does not double-restore inventory when a concurrent cancellation wins", async () => {
    mocks.orderFindFirst.mockResolvedValue(order({ status: "confirmed", items: [{ productId, name: "Product", quantity: 2 }] }));
    mocks.orderUpdateMany.mockResolvedValue({ count: 0 });
    mocks.transaction.mockImplementation(async fn => fn({ companyOrder: { updateMany: mocks.orderUpdateMany }, companyProduct: { updateMany: mocks.productUpdateMany } }));
    await expect(service.cancelOrder(organizationId, orderId)).rejects.toThrow("order changed");
    expect(mocks.productUpdateMany).not.toHaveBeenCalled();
  });

});
