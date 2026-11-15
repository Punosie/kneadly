import "server-only";
import type { Tx } from "../db";

/**
 * Atomically increments and returns the next value of a named sequence.
 * Runs inside the caller's transaction, so a rolled-back document never consumes a number.
 */
export async function nextSequence(tx: Tx, key: string, start = 1): Promise<number> {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "Counter" ("key", "value") VALUES (${key}, ${start})
    ON CONFLICT ("key") DO UPDATE SET "value" = "Counter"."value" + 1
    RETURNING "value"`;
  return Number(rows[0].value);
}
