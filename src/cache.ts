export interface CacheControl {
  [directive: string]: string | true;
}

export type Verdict = "fresh" | "stale" | "unvalidated" | "uncacheable";

export interface CacheReport {
  maxAge: number | null;
  sMaxAge: number | null;
  noStore: boolean;
  noCache: boolean;
  mustRevalidate: boolean;
  immutable: boolean;
  age: number;
  etag: string | null;
  lastModified: string | null;
  lifetime: number | null;
  remaining: number | null;
  verdict: Verdict;
}

const DIRECTIVE_NAME = /^[a-z0-9_-]+$/i;

export function parseCacheControl(value: string | null): CacheControl {
  const directives: CacheControl = {};
  if (!value) return directives;
  for (const chunk of value.split(",")) {
    const entry = chunk.trim();
    if (!entry) continue;
    const eq = entry.indexOf("=");
    if (eq === -1) {
      const bare = entry.toLowerCase();
      if (DIRECTIVE_NAME.test(bare)) directives[bare] = true;
      continue;
    }
    const name = entry.slice(0, eq).trim().toLowerCase();
    if (!DIRECTIVE_NAME.test(name)) continue;
    let arg = entry.slice(eq + 1).trim();
    if (arg.length >= 2 && arg.startsWith('"') && arg.endsWith('"')) {
      arg = arg.slice(1, -1);
    }
    directives[name] = arg;
  }
  return directives;
}

export function secondsDirective(cc: CacheControl, name: string): number | null {
  const raw = cc[name];
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

export function parseAgeHeader(value: string | null): number {
  const trimmed = (value ?? "").trim();
  if (!/^\d+$/.test(trimmed)) return 0;
  return Number(trimmed);
}

export function parseHttpDate(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : Math.floor(parsed / 1000);
}

export function analyze(headers: Headers): CacheReport {
  const cc = parseCacheControl(headers.get("cache-control"));
  const maxAge = secondsDirective(cc, "max-age");
  const sMaxAge = secondsDirective(cc, "s-maxage");
  const age = parseAgeHeader(headers.get("age"));
  const etag = headers.get("etag");
  const lastModified = headers.get("last-modified");
  const lifetime = sMaxAge ?? maxAge;
  const remaining = lifetime === null ? null : Math.max(0, lifetime - age);
  const hasValidator = Boolean(etag || lastModified);

  let verdict: Verdict = "uncacheable";
  if (cc["no-store"] === true) {
    verdict = "uncacheable";
  } else if (lifetime === null) {
    verdict = hasValidator ? "unvalidated" : "uncacheable";
  } else if (remaining !== null && remaining > 0) {
    verdict = "fresh";
  } else {
    verdict = "stale";
  }

  return {
    maxAge,
    sMaxAge,
    noStore: cc["no-store"] === true,
    noCache: cc["no-cache"] === true,
    mustRevalidate: cc["must-revalidate"] === true,
    immutable: cc["immutable"] === true,
    age,
    etag,
    lastModified,
    lifetime,
    remaining,
    verdict,
  };
}

export function formatReport(report: CacheReport): string {
  const parts: string[] = [report.verdict];
  if (report.lifetime !== null) {
    parts.push(`ttl=${report.lifetime}s`, `remaining=${report.remaining}s`);
  }
  if (report.age > 0) parts.push(`age=${report.age}s`);
  if (report.etag) parts.push("etag");
  if (report.lastModified) parts.push("last-modified");
  if (report.noCache) parts.push("no-cache");
  if (report.mustRevalidate) parts.push("must-revalidate");
  if (report.immutable) parts.push("immutable");
  return parts.join(" ");
}
