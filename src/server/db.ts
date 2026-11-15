import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { log } from "./log";

// @prisma/adapter-pg 7.x pipelines queries inside interactive transactions, which makes pg 8.x print
// a one-time deprecation notice ("client.query() when the client is already executing a query").
// It is upstream, harmless, and would clutter the debug terminal, so only that exact notice is muted.
const g0 = globalThis as unknown as { __kneadlyWarnFilter?: boolean };
if (!g0.__kneadlyWarnFilter) {
  g0.__kneadlyWarnFilter = true;
  const original = process.emitWarning.bind(process);
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const msg = typeof warning === "string" ? warning : warning?.message;
    if (msg?.includes("client is already executing a query")) return;
    return (original as (...a: unknown[]) => void)(warning, ...rest);
  }) as typeof process.emitWarning;
}

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    log: [
      { level: "warn", emit: "event" },
      { level: "error", emit: "event" },
      { level: "query", emit: "event" },
    ],
  });
  client.$on("warn", (e) => log.warn({ target: e.target }, `[prisma] ${e.message}`));
  client.$on("error", (e) => log.error({ target: e.target }, `[prisma] ${e.message}`));
  client.$on("query", (e) => {
    if (log.isLevelEnabled("trace")) log.trace({ ms: e.duration, params: e.params }, `[sql] ${e.query}`);
  });
  return client;
}

const g = globalThis as unknown as { __kneadlyDb?: PrismaClient };
export const db: PrismaClient = g.__kneadlyDb ?? (g.__kneadlyDb = createClient());

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
