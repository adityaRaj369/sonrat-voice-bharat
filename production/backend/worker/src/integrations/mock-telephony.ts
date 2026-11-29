import { randomUUID } from "node:crypto";
import { childLogger } from "../lib/logger.js";

export interface PlaceCallRequest { from: string; to: string; timeoutSeconds?: number }
export interface PlaceCallResult { providerCallId: string; status: "initiated" | "queued" | "failed" }
export interface TelephonyClient {
  placeOutboundCall(req: PlaceCallRequest): Promise<PlaceCallResult>;
  hangup(providerCallId: string): Promise<void>;
}

export class MockTelephonyClient implements TelephonyClient {
  private readonly log = childLogger({ component: "telephony-mock" });
  async placeOutboundCall(req: PlaceCallRequest): Promise<PlaceCallResult> {
    const providerCallId = `mock-telephony-${randomUUID()}`;
    this.log.info({ providerCallId, from: req.from, to: req.to }, "mock outbound call placed");
    return { providerCallId, status: "initiated" };
  }
  async hangup(providerCallId: string): Promise<void> {
    this.log.info({ providerCallId }, "mock hangup");
  }
}
