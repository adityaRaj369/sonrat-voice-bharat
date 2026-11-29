import { afterEach, describe, expect, it, vi } from "vitest";
import { delayedDelivery } from "./delayed-delivery.js";
afterEach(() => vi.useRealTimers());
describe("durable delayed jobs", () => {
  it("does not acknowledge work while it exists only in memory", async () => {
    vi.useFakeTimers();
    const message = { ack: vi.fn(), nack: vi.fn() }, publish = vi.fn().mockResolvedValue(undefined);
    const timers = new Set<NodeJS.Timeout>();
    delayedDelivery(message, {availableAt: Date.now()+60000}, publish, timers);
    expect(message.ack).not.toHaveBeenCalled();
    for (const timer of timers) clearTimeout(timer); // deployment terminates timers
    await vi.advanceTimersByTimeAsync(60000);
    expect(message.ack).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });
  it("acknowledges only after successful publication", async () => {
    vi.useFakeTimers();
    const message = { ack: vi.fn(), nack: vi.fn() };
    delayedDelivery(message, { availableAt: Date.now()+100 }, vi.fn().mockResolvedValue(undefined), new Set());
    await vi.advanceTimersByTimeAsync(100);
    expect(message.ack).toHaveBeenCalledOnce();
  });
  it("redelivers if publication fails", async () => {
    vi.useFakeTimers();
    const message = { ack: vi.fn(), nack: vi.fn() };
    delayedDelivery(message, { availableAt: Date.now()+100 }, vi.fn().mockRejectedValue(new Error("network")), new Set());
    await vi.advanceTimersByTimeAsync(100);
    expect(message.ack).not.toHaveBeenCalled();
    expect(message.nack).toHaveBeenCalledOnce();
  });
});
