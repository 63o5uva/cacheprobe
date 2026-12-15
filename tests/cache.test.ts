import assert from "node:assert/strict";
import test from "node:test";

import {
  analyze,
  formatReport,
  parseAgeHeader,
  parseCacheControl,
  parseHttpDate,
  secondsDirective,
} from "../src/cache.ts";
import { parseUrlList } from "../src/probe.ts";

test("parses bare and quoted directives", () => {
  const cc = parseCacheControl('max-age=600, no-cache, private="set-cookie"');
  assert.equal(cc["max-age"], "600");
  assert.equal(cc["no-cache"], true);
  assert.equal(cc.private, "set-cookie");
});

test("ignores malformed directive names", () => {
  const cc = parseCacheControl("max-age=60, bad name=1, =oops");
  assert.deepEqual(Object.keys(cc), ["max-age"]);
});

test("reads numeric directives only", () => {
  const cc = parseCacheControl("max-age=60, s-maxage=abc, stale-while-revalidate=30");
  assert.equal(secondsDirective(cc, "max-age"), 60);
  assert.equal(secondsDirective(cc, "s-maxage"), null);
  assert.equal(secondsDirective(cc, "stale-while-revalidate"), 30);
});

test("age header falls back to zero", () => {
  assert.equal(parseAgeHeader("120"), 120);
  assert.equal(parseAgeHeader(null), 0);
  assert.equal(parseAgeHeader("later"), 0);
});

test("parses http dates to epoch seconds", () => {
  assert.equal(parseHttpDate("Thu, 01 Jan 1970 00:01:00 GMT"), 60);
  assert.equal(parseHttpDate("not a date"), null);
});

test("marks fresh responses with remaining lifetime", () => {
  const headers = new Headers({ "cache-control": "public, max-age=600", age: "100", etag: '"v1"' });
  const report = analyze(headers);
  assert.equal(report.verdict, "fresh");
  assert.equal(report.lifetime, 600);
  assert.equal(report.remaining, 500);
});

test("prefers s-maxage over max-age", () => {
  const headers = new Headers({ "cache-control": "max-age=60, s-maxage=900", age: "30" });
  assert.equal(analyze(headers).lifetime, 900);
});

test("flags expired and uncacheable responses", () => {
  const stale = new Headers({ "cache-control": "max-age=60", age: "90" });
  assert.equal(analyze(stale).verdict, "stale");
  const noStore = new Headers({ "cache-control": "no-store", etag: '"v1"' });
  assert.equal(analyze(noStore).verdict, "uncacheable");
  const validatorOnly = new Headers({ "last-modified": "Thu, 01 Jan 1970 00:01:00 GMT" });
  assert.equal(analyze(validatorOnly).verdict, "unvalidated");
});

test("formats report details for text output", () => {
  const headers = new Headers({ "cache-control": "public, max-age=600", age: "60", etag: '"v2"' });
  assert.equal(formatReport(analyze(headers)), "fresh ttl=600s remaining=540s age=60s etag");
});

test("splits url lists and skips comments", () => {
  const urls = parseUrlList("# targets\nhttps://a.internal/x.js\n\nhttps://b.internal/y.css\n");
  assert.deepEqual(urls, ["https://a.internal/x.js", "https://b.internal/y.css"]);
});
