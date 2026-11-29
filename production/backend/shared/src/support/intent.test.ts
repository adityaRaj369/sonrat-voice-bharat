import { describe, expect, it } from "vitest";
import { classifySupportRequest, isCommerceRequest, isSupportRequest } from "./intent.js";

describe("support request intent", () => {
  it("treats a product order as commerce", () => {
    expect(classifySupportRequest("I want to place an order for a laptop")).toBe(
      "commerce",
    );
    expect(isCommerceRequest("Can you tell me the price of this product?")).toBe(true);
    expect(isSupportRequest("I want to place an order")).toBe(false);
  });

  it("treats a complaint about an order as support", () => {
    expect(
      classifySupportRequest("My order was wrong and I want to raise a complaint"),
    ).toBe("support");
    expect(isSupportRequest("The payment failed and the order was not received")).toBe(
      true,
    );
  });

  it("does not classify unrelated text", () => {
    expect(classifySupportRequest("I would like to speak with someone")).toBe("unknown");
  });
});
