import { execSync } from "node:child_process";
import fs from "node:fs";

/** Prepares the dedicated test database (migrations + fresh demo seed) before the suite runs. */
export default function globalSetup() {
  const env: Record<string, string> = { ...(process.env as Record<string, string>) };
  if (!process.env.CI && fs.existsSync(".env.test")) {
    for (const line of fs.readFileSync(".env.test", "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/.exec(line);
      if (m) env[m[1]] = m[2];
    }
  }
  if (!env.DATABASE_URL?.includes("test")) {
    throw new Error(`Refusing to reset a database that doesn't look like a test database: ${env.DATABASE_URL}`);
  }
  // Apply migrations without dropping anything; the seed then clears and refills the test data.
  execSync("pnpm exec prisma migrate deploy", { stdio: "inherit", env });
  execSync("pnpm exec tsx --conditions=react-server prisma/seed/index.ts", { stdio: "inherit", env });
}
