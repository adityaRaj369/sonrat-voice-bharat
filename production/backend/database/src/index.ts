import { PrismaClient } from "@prisma/client";

function withPoolSettings(databaseUrl: string): string {
  // Prisma's PostgreSQL connector supports these settings in the connection
  // URL. Preserve explicit provider values so managed poolers remain in charge
  // when an operator has already tuned them.
  try {
    const url = new URL(databaseUrl);
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") return databaseUrl;
    const limit = process.env.DATABASE_CONNECTION_LIMIT ?? "20";
    const timeout = process.env.DATABASE_POOL_TIMEOUT_SECONDS ?? "15";
    if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", limit);
    if (!url.searchParams.has("pool_timeout")) url.searchParams.set("pool_timeout", timeout);
    return url.toString();
  } catch {
    // Let Prisma report malformed DATABASE_URL with its normal diagnostic.
    return databaseUrl;
  }
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: { db: { url: withPoolSettings(process.env.DATABASE_URL ?? "") } },
    log:
      process.env.NODE_ENV === "development"
        ? ["error", "warn"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export * from "@prisma/client";
export { prisma as db };
