import "server-only";

import { and, asc, eq, isNotNull, lte, notInArray, or, sql, type SQL } from "drizzle-orm";

import { getDb } from "@/server/db/client";
import { mediaAssets } from "@/server/db/schema";
import { mediaObjectCleanup } from "@/server/db/schema-media";

import { logStorageError } from "./service-shared";
import { getMediaStorage, type ObjectStorage } from "./storage";

export type CleanupReport = { removed: number; failed: number; skippedReferenced: number; unconfigured: boolean };

/**
 * Platform maintenance (MIDIA.md §4), the one media operation that is not
 * tenant-scoped: it processes due outbox rows of every shop. It never reads
 * object content; each key is checked by the drivers (./keys) and carries the
 * shop prefix enforced by the database. For each due row: lock it
 * (FOR UPDATE SKIP LOCKED), delete the object (missing = success), delete the
 * row; on failure count the attempt and keep the row for the next run. A
 * finalization that finds its "pending" row gone aborts, so an object is never
 * referenced after being deleted here. In production it must run periodically
 * (pending: task runner of Fase 0/2). Run: `npm run media:cleanup`.
 */
export async function runMediaCleanup(input: { now: Date; storage?: ObjectStorage | null; limit?: number }): Promise<CleanupReport> {
  const storage = input.storage === undefined ? getMediaStorage() : input.storage;
  const report: CleanupReport = { removed: 0, failed: 0, skippedReferenced: 0, unconfigured: storage === null };
  if (!storage) return report;
  const limit = input.limit ?? 1000;
  const failedIds: string[] = [];

  for (let processed = 0; processed < limit; processed += 1) {
    const outcome = await getDb().transaction(async (tx) => {
      const filters: SQL[] = [lte(mediaObjectCleanup.notBefore, input.now)];
      if (failedIds.length > 0) filters.push(notInArray(mediaObjectCleanup.id, failedIds));
      const [row] = await tx
        .select()
        .from(mediaObjectCleanup)
        .where(and(...filters))
        .orderBy(asc(mediaObjectCleanup.notBefore), asc(mediaObjectCleanup.id))
        .limit(1)
        .for("update", { skipLocked: true });
      if (!row) return null;

      // Defense in depth: never delete an object that a live row still references.
      const [referenced] = await tx
        .select({ id: mediaAssets.id })
        .from(mediaAssets)
        .where(
          and(
            eq(mediaAssets.shopId, row.shopId),
            or(
              eq(mediaAssets.publicKey, row.objectKey),
              and(eq(mediaAssets.privateKey, row.objectKey), eq(mediaAssets.state, "ready"), isNotNull(mediaAssets.privateKey)),
            ),
          ),
        )
        .limit(1);
      if (referenced) {
        await tx.delete(mediaObjectCleanup).where(eq(mediaObjectCleanup.id, row.id));
        return { id: row.id, status: "referenced" as const };
      }

      try {
        await storage.delete(row.bucket, row.objectKey);
      } catch (error) {
        logStorageError("limpeza", error);
        await tx.update(mediaObjectCleanup).set({ attempts: sql`${mediaObjectCleanup.attempts} + 1` }).where(eq(mediaObjectCleanup.id, row.id));
        return { id: row.id, status: "failed" as const };
      }
      await tx.delete(mediaObjectCleanup).where(eq(mediaObjectCleanup.id, row.id));
      return { id: row.id, status: "removed" as const };
    });
    if (!outcome) break;
    if (outcome.status === "removed") report.removed += 1;
    if (outcome.status === "referenced") report.skippedReferenced += 1;
    if (outcome.status === "failed") {
      report.failed += 1;
      failedIds.push(outcome.id);
    }
  }
  return report;
}
