import { analyze, type CacheReport } from "./cache.ts";

export interface ProbeOptions {
  method: string;
  timeoutMs: number;
}

export interface ProbeResult {
  url: string;
  status: number | null;
  elapsedMs: number;
  report: CacheReport | null;
  error: string | null;
}

export function parseUrlList(text: string): string[] {
  const urls: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    urls.push(line);
  }
  return urls;
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.name === "AbortError" ? "timeout" : error.message;
  }
  return String(error);
}

export async function probeUrl(url: string, options: ProbeOptions): Promise<ProbeResult> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  try {
    const response = await fetch(url, {
      method: options.method,
      redirect: "follow",
      signal: controller.signal,
      headers: { "user-agent": "cacheprobe/0.1" },
    });
    await response.body?.cancel();
    return {
      url,
      status: response.status,
      elapsedMs: Math.round(performance.now() - started),
      report: analyze(response.headers),
      error: null,
    };
  } catch (error) {
    return {
      url,
      status: null,
      elapsedMs: Math.round(performance.now() - started),
      report: null,
      error: describeError(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}
