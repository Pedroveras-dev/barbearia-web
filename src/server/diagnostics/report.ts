/**
 * Health report of an on-premise installation (one shop per machine).
 *
 * Pure: every function here turns already-collected values into a check, so
 * the thresholds and the overall status are tested without a database, a
 * filesystem or a clock. The IO lives in `probe.ts`.
 */

export type CheckLevel = "ok" | "warn" | "fail";
export type HealthStatus = "ok" | "degraded" | "failing";

export type Check = {
  level: CheckLevel;
  summary: string;
  details: Record<string, unknown>;
};

export type HealthReport = {
  status: HealthStatus;
  version: string;
  uptimeSeconds: number;
  checkedAt: string;
  checks: Record<string, Check>;
};

/** A backup older than this is worth a warning in the panel support asks about. */
export const BACKUP_WARN_HOURS = 36;
/** Free space below this on the data volume risks a dump or a photo upload failing. */
export const DISK_WARN_FREE_BYTES = 1024 * 1024 * 1024;
export const DISK_FAIL_FREE_BYTES = 200 * 1024 * 1024;

/**
 * Fail dominates, then warn. A read-only licence is a business condition, not
 * an outage: the site keeps serving, so it only degrades the report.
 */
export function overallStatus(checks: Record<string, Check>): HealthStatus {
  const levels = Object.values(checks).map((check) => check.level);
  if (levels.includes("fail")) return "failing";
  if (levels.includes("warn")) return "degraded";
  return "ok";
}

export function buildReport(input: {
  version: string;
  uptimeSeconds: number;
  now: Date;
  checks: Record<string, Check>;
}): HealthReport {
  return {
    status: overallStatus(input.checks),
    version: input.version,
    uptimeSeconds: Math.max(0, Math.round(input.uptimeSeconds)),
    checkedAt: input.now.toISOString(),
    checks: input.checks,
  };
}

export function databaseCheck(input: {
  ok: boolean;
  latencyMs?: number;
  appliedMigrations?: number;
  totalMigrations?: number;
  lastMigration?: string | null;
  error?: string;
}): Check {
  if (!input.ok) {
    return {
      level: "fail",
      summary: "Banco de dados indisponível",
      details: { latencyMs: input.latencyMs ?? null, error: input.error ?? null },
    };
  }
  const applied = input.appliedMigrations;
  const total = input.totalMigrations;
  const pending = applied !== undefined && total !== undefined ? Math.max(0, total - applied) : null;
  const level: CheckLevel = pending === null || pending === 0 ? "ok" : "warn";
  return {
    level,
    summary:
      level === "ok"
        ? "Banco de dados respondendo"
        : `Banco de dados respondendo, ${pending} migração(ões) pendente(s)`,
    details: {
      latencyMs: input.latencyMs ?? null,
      appliedMigrations: applied ?? null,
      totalMigrations: total ?? null,
      pendingMigrations: pending,
      lastMigration: input.lastMigration ?? null,
    },
  };
}

/** `state` is the licence state from the offline licence module. */
export function licenseCheck(input: {
  state: string;
  canWrite: boolean;
  daysUntilExpiry?: number;
  graceDaysRemaining?: number;
  shopSlug?: string;
  validUntil?: string;
}): Check {
  const details = {
    state: input.state,
    canWrite: input.canWrite,
    shopSlug: input.shopSlug ?? null,
    validUntil: input.validUntil ?? null,
    daysUntilExpiry: input.daysUntilExpiry ?? null,
    graceDaysRemaining: input.graceDaysRemaining ?? null,
  };
  if (input.state === "active" || input.state === "grace") {
    return {
      level: input.state === "active" ? "ok" : "warn",
      summary: input.state === "active" ? "Licença ativa" : "Licença em tolerância (somente leitura após o prazo)",
      details,
    };
  }
  if (input.state === "unconfigured") {
    return { level: "warn", summary: "Licença não configurada nesta instalação", details };
  }
  return { level: "fail", summary: "Licença inválida ou vencida: sistema em somente leitura", details };
}

export function diskCheck(input: { freeBytes: number; totalBytes: number }): Check {
  const details = {
    freeBytes: input.freeBytes,
    totalBytes: input.totalBytes,
    freePercent: input.totalBytes > 0 ? Math.round((input.freeBytes / input.totalBytes) * 100) : null,
  };
  if (input.freeBytes < DISK_FAIL_FREE_BYTES) {
    return { level: "fail", summary: "Espaço em disco crítico nos dados", details };
  }
  if (input.freeBytes < DISK_WARN_FREE_BYTES) {
    return { level: "warn", summary: "Pouco espaço livre nos dados", details };
  }
  return { level: "ok", summary: "Espaço em disco suficiente", details };
}

export function backupsCheck(input: {
  count: number;
  lastAt: string | null;
  lastSizeBytes: number | null;
  now: Date;
}): Check {
  const last = input.lastAt ? new Date(input.lastAt) : null;
  const ageHours = last ? Math.max(0, Math.round(((input.now.getTime() - last.getTime()) / 3_600_000) * 10) / 10) : null;
  const details = {
    count: input.count,
    lastAt: input.lastAt,
    lastSizeBytes: input.lastSizeBytes,
    ageHours,
    warnAfterHours: BACKUP_WARN_HOURS,
  };
  if (!last) {
    return { level: "warn", summary: "Nenhum backup encontrado nesta instalação", details };
  }
  if (ageHours !== null && ageHours > BACKUP_WARN_HOURS) {
    return { level: "warn", summary: `Último backup há ${Math.round(ageHours)} h`, details };
  }
  return { level: "ok", summary: "Backup recente disponível", details };
}
