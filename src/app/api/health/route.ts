import { timingSafeEqual } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { collectHealth } from "@/server/diagnostics/probe";

/**
 * Health of the on-premise installation, answered on the platform host.
 *
 *   GET /api/health                  -> { status, version, checkedAt, uptimeSeconds }
 *   GET /api/health + x-health-token -> full report (database, licence, disk, backups)
 *
 * The public body exposes no paths, error messages or personal data: it only
 * tells a monitoring check whether the shop is up. Details require the token
 * configured at install time (HEALTH_TOKEN), compared in constant time.
 *
 * 200 = up (possibly degraded), 503 = database unavailable. Cloudflare Tunnel
 * and the local watchdog poll this endpoint.
 */

function presentedToken(request: NextRequest): string | null {
  const direct = request.headers.get("x-health-token");
  if (direct) return direct;
  const authorization = request.headers.get("authorization");
  if (authorization?.toLowerCase().startsWith("bearer ")) return authorization.slice(7).trim();
  return null;
}

function tokenMatches(presented: string | null, expected: string | undefined): boolean {
  if (!presented || !expected || expected.length < 16) return false;
  const a = Buffer.from(presented, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const report = await collectHealth();
  const detailed = tokenMatches(presentedToken(request), process.env.HEALTH_TOKEN);
  const body = detailed
    ? report
    : {
        status: report.status,
        version: report.version,
        checkedAt: report.checkedAt,
        uptimeSeconds: report.uptimeSeconds,
      };
  return NextResponse.json(body, {
    status: report.status === "failing" ? 503 : 200,
    headers: { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" },
  });
}
