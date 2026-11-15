import "server-only";
import fs from "node:fs";
import path from "node:path";
import pino from "pino";
import pretty from "pino-pretty";

/**
 * Structured logger.
 *  - terminal: human-readable (pino-pretty) so errors are obvious while `pnpm dev` runs
 *  - logs/app.log: JSON lines for later inspection
 * LOG_LEVEL: trace | debug | info | warn | error (default debug in dev, info in prod).
 */
function createLogger() {
  const level = process.env.LOG_LEVEL || (process.env.NODE_ENV === "production" ? "info" : "debug");
  const streams: pino.StreamEntry[] = [
    {
      level: level as pino.Level,
      stream: pretty({
        colorize: true,
        translateTime: "SYS:HH:MM:ss.l",
        ignore: "pid,hostname",
        singleLine: false,
        sync: true,
      }),
    },
  ];
  try {
    const dir = path.join(process.cwd(), "logs");
    fs.mkdirSync(dir, { recursive: true });
    streams.push({
      level: level as pino.Level,
      stream: pino.destination({ dest: path.join(dir, "app.log"), sync: false, mkdir: true }),
    });
  } catch {
    // read-only filesystem: terminal logging only
  }
  return pino(
    { level, base: { app: "kneadly" }, serializers: { err: pino.stdSerializers.err } },
    pino.multistream(streams),
  );
}

const g = globalThis as unknown as { __kneadlyLog?: pino.Logger };
export const log: pino.Logger = g.__kneadlyLog ?? (g.__kneadlyLog = createLogger());
