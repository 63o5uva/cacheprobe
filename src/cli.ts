import { readFileSync } from "node:fs";

import { formatReport } from "./cache.ts";
import { mapLimit, parseUrlList, probeUrl, type ProbeResult } from "./probe.ts";

interface Options {
  file: string;
  method: string;
  timeoutMs: number;
  concurrency: number;
  json: boolean;
  help: boolean;
}

const HELP = [
  "Usage: cacheprobe <urls.txt|-> [options]",
  "",
  "Options:",
  "  --method <HEAD|GET>  request method (default: HEAD)",
  "  --timeout <ms>       per-request timeout (default: 8000)",
  "  --concurrency <n>    parallel requests (default: 4)",
  "  --json               emit one JSON object per line",
  "  --help               print this message",
  "",
  "Exit codes: 0 all fresh, 1 stale or failed, 2 usage error.",
].join("\n");

function fail(message: string): never {
  throw new Error(message);
}

function requireValue(argv: string[], index: number, flag: string): string {
  const value = argv[index];
  if (value === undefined) fail(`${flag} needs a value`);
  return value;
}

function positiveInt(raw: string, flag: string): number {
  if (!/^\d+$/.test(raw) || Number(raw) < 1) fail(`${flag} must be a positive integer`);
  return Number(raw);
}

export function parseArgs(argv: string[]): Options {
  const options: Options = {
    file: "",
    method: "HEAD",
    timeoutMs: 8000,
    concurrency: 4,
    json: false,
    help: false,
  };
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--method") {
      i += 1;
      options.method = requireValue(argv, i, "--method").toUpperCase();
      if (options.method !== "HEAD" && options.method !== "GET") {
        fail("method must be HEAD or GET");
      }
    } else if (arg === "--timeout") {
      i += 1;
      options.timeoutMs = positiveInt(requireValue(argv, i, "--timeout"), "--timeout");
    } else if (arg === "--concurrency") {
      i += 1;
      options.concurrency = positiveInt(requireValue(argv, i, "--concurrency"), "--concurrency");
    } else if (arg.startsWith("-") && arg !== "-") {
      fail(`unknown flag ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length > 1) fail("expected a single url list");
  options.file = positional[0] ?? "";
  return options;
}

function readInput(file: string): string {
  if (file === "-") return readFileSync(0, "utf8");
  return readFileSync(file, "utf8");
}

function printResult(result: ProbeResult, json: boolean): void {
  if (json) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }
  const status = result.status === null ? "ERR" : String(result.status);
  const detail = result.report ? formatReport(result.report) : (result.error ?? "no response");
  process.stdout.write(`${status.padEnd(3)} ${result.url} ${detail}\n`);
}

function safeParse(argv: string[]): Options | null {
  try {
    return parseArgs(argv);
  } catch (error) {
    process.stderr.write(`cacheprobe: ${(error as Error).message}\n`);
    return null;
  }
}

export async function main(argv: string[]): Promise<number> {
  const options = safeParse(argv);
  if (options === null) return 2;
  if (options.help) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  if (!options.file) {
    process.stderr.write("cacheprobe: missing url list\n");
    return 2;
  }
  let urls: string[];
  try {
    urls = parseUrlList(readInput(options.file));
  } catch {
    process.stderr.write(`cacheprobe: cannot read ${options.file}\n`);
    return 2;
  }
  if (urls.length === 0) {
    process.stderr.write("cacheprobe: url list is empty\n");
    return 2;
  }
  const results = await mapLimit(urls, options.concurrency, (url) =>
    probeUrl(url, { method: options.method, timeoutMs: options.timeoutMs }),
  );
  for (const result of results) printResult(result, options.json);
  const clean = results.every((result) => result.error === null && result.report?.verdict === "fresh");
  return clean ? 0 : 1;
}

const entry = process.argv[1];
if (entry !== undefined && entry.endsWith("cli.ts")) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
