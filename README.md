# cacheprobe

Send HEAD requests to a list of URLs and report the cache headers that decide
whether an edge node can reuse the response. Built for checking CDN and proxy
behaviour after a deploy, without pulling full bodies.

## Quick start

```sh
node --experimental-strip-types src/cli.ts urls.txt --method HEAD
```

`urls.txt` holds one absolute URL per line; blank lines and `#` comments are
skipped.

```text
# targets
https://static.internal/assets/app.js
https://static.internal/assets/app.css
```

Sample output:

```text
200 https://static.internal/assets/app.js fresh ttl=600s remaining=540s age=60s etag
200 https://static.internal/assets/app.css stale ttl=60s remaining=0s age=120s last-modified
ERR https://static.internal/assets/missing.js timeout
```

## Flags

| Flag | Default | Meaning |
| --- | --- | --- |
| `--method <HEAD\|GET>` | `HEAD` | Request method; GET bodies are cancelled after headers arrive |
| `--timeout <ms>` | `8000` | Per-request timeout |
| `--concurrency <n>` | `4` | Requests in flight at once |
| `--json` | off | One JSON object per line instead of text |
| `--help` | off | Print usage |

Positional argument: path to the URL list, or `-` to read stdin.

## Verdicts

- `fresh` — `max-age` (or `s-maxage`) exceeds the `Age` header.
- `stale` — lifetime elapsed; the entry needs revalidation or a refetch.
- `unvalidated` — no lifetime, but an `ETag` or `Last-Modified` is present.
- `uncacheable` — `no-store`, or no lifetime and no validator.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Every probe returned `fresh` |
| `1` | At least one stale, unvalidated, uncacheable, or failed probe |
| `2` | Bad flags, unreadable list, or empty input |

## Tests

```sh
node --experimental-strip-types --test tests/
```

Source: https://github.com/63o5uva/cacheprobe
