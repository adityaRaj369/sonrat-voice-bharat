import { describe, expect, it } from "vitest";
import { calculateRatedCredits } from "../services/credit.service.js";

describe("voice credit rating", () => {
  it("rates inbound calls per second with a ceiling", () => {
    expect(calculateRatedCredits(0, 65n)).toBe(0n);
    expect(calculateRatedCredits(1, 65n)).toBe(2n);
    expect(calculateRatedCredits(60, 65n)).toBe(65n);
    expect(calculateRatedCredits(61, 65n)).toBe(67n);
  });

  it("rates outbound calls independently", () => {
    expect(calculateRatedCredits(30, 70n)).toBe(35n);
    expect(calculateRatedCredits(120, 70n)).toBe(140n);
  });

  it("never produces a negative charge", () => {
    expect(calculateRatedCredits(-10, 70n)).toBe(0n);
  });
});
