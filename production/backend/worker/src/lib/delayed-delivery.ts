/** Keep the broker delivery unacknowledged until its durable replacement exists.
 * A deployment can terminate this timer safely: Pub/Sub redelivers the original.
 */
export function delayedDelivery<T extends { availableAt?: number }>(
  message: { ack(): void; nack(): void }, job: T,
  publish: (job: T, delayMs: number) => Promise<void>,
  timers: Set<NodeJS.Timeout>,
): void {
  const timer = setTimeout(() => {
    timers.delete(timer);
    void publish(job, Math.max(0, (job.availableAt ?? 0) - Date.now()))
      .then(() => message.ack(), () => message.nack());
  }, Math.min(Math.max(0, (job.availableAt ?? 0) - Date.now()), 30_000));
  timers.add(timer);
}
