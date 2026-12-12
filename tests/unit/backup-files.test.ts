import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  assertManifest,
  backupName,
  manifestName,
  newManifest,
  selectForDeletion,
  sha256File,
  stampOf,
} from "../../scripts/local/lib/backup-files.mjs";

const T = new Date("2026-12-12T17:05:25.718Z");

let dir: string | null = null;

afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = null;
});

describe("backup file names", () => {
  it("round-trips the instant encoded in the dump name", () => {
    const name = backupName(T);
    expect(name).toBe("barbearia-2026-12-12T17-05-25-718Z.dump");
    expect(stampOf(name)?.toISOString()).toBe(T.toISOString());
    expect(manifestName(name)).toBe(`${name}.json`);
  });

  it("ignores names it did not create (they are never deleted)", () => {
    expect(stampOf("backup-do-cliente.dump")).toBeNull();
    expect(stampOf("barbearia-2026-13-40T99-00-00-000Z.dump")).toBeNull();
  });
});

describe("retention", () => {
  const names = [
    backupName(new Date("2026-12-10T03:00:00.000Z")),
    backupName(new Date("2026-12-12T03:00:00.000Z")),
    backupName(new Date("2026-12-11T03:00:00.000Z")),
    "backup-do-cliente.dump",
  ];

  it("keeps the newest N and ignores foreign files", () => {
    expect(selectForDeletion(names, { keep: 2 })).toEqual([backupName(new Date("2026-12-10T03:00:00.000Z"))]);
  });

  it("never deletes the newest dump, even with keep = 0", () => {
    const removed = selectForDeletion(names, { keep: 0 });
    expect(removed).not.toContain(backupName(new Date("2026-12-12T03:00:00.000Z")));
    expect(removed).toHaveLength(2);
  });

  it("rejects an invalid keep", () => {
    expect(() => selectForDeletion(names, { keep: -1 })).toThrow(/keep/);
  });
});

describe("manifest and checksum", () => {
  it("accepts a manifest produced by the backup flow", () => {
    const manifest = newManifest({
      createdAt: T,
      database: "barbearia",
      size: 1234,
      sha256: "a".repeat(64),
      migrations: { total: 8, last: "0007_fotos_autorizadas" },
      appVersion: "0.1.0",
      label: "manual",
    });
    expect(assertManifest(manifest)).toBe(manifest);
    expect(manifest).toMatchObject({ format: 1, database: "barbearia", label: "manual" });
  });

  it("refuses malformed manifests before a restore trusts them", () => {
    expect(() => assertManifest(null)).toThrow();
    expect(() => assertManifest({})).toThrow(/versão/i);
    expect(() =>
      assertManifest({ format: 1, createdAt: T.toISOString(), database: "barbearia", size: 0, sha256: "a".repeat(64) }),
    ).toThrow(/tamanho/i);
    expect(() =>
      assertManifest({ format: 1, createdAt: T.toISOString(), database: "barbearia", size: 1, sha256: "xyz" }),
    ).toThrow(/checksum/i);
  });

  it("computes the SHA-256 of a file", async () => {
    dir = await mkdtemp(join(tmpdir(), "bw-backup-"));
    const file = join(dir, "dump.bin");
    await writeFile(file, "barbearia");
    await expect(sha256File(file)).resolves.toBe("71c5ac7d50a0e8bc219cfee994ac96e67d330ca125bf776218cfb1a3a56bd944");
  });
});
