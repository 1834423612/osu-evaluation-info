# Translation provider state and operations

English · [简体中文](zh-CN/translation-operations.md) · [Translation behavior](translation.md)

Inspect `pnpm translation:status` or `osu_translation.v_provider_status`. Historical failures, current health and current admission are separate. The server calls Bilibili 35B/9B and configured NAS Ollama; Google executes directly in each browser.

## Initialize or upgrade

Back up the whole `osu_translation` schema with its tables, constraints and views before upgrading. Use protected PostgreSQL connection environment variables and private backup storage; do not put connection strings in command arguments or reports. Check archive readability and test restoration in an isolated database. The [account backup](user-data.md#database-backup-before-deployment) covers a different domain and does not replace this backup.

```sh
pnpm db:translation:init
pnpm translation:status --json
```

Initialization is additive and idempotent, but it writes schema changes. Run it explicitly before deploying the new translation adapters. It upgrades existing provider/source CHECK constraints to accept both Bilibili models, preserves old state and usage, and creates the academic glossary record. A website deployment does not run this migration. Include `academic_glossary` in every translation-domain backup and restore.

## Data responsibilities

| Table | Purpose | Routing authority |
| --- | --- | --- |
| `provider_nodes` | Execution location, enablement, timeout, concurrency and cooldown | Server configuration; browser rows describe client policy |
| `provider_state` | Per-server-provider health, failure streak, retry, results and generation | Shared current state |
| `provider_attempts` | Actual calls, probes, outcomes, timing and expiring leases | Live leases enforce concurrency |
| `provider_transitions` | State changes, reasons and operator provenance | Audit only |
| `browser_provider_state` | Latest anonymous page-session reports | Observation only |
| `usage_daily` | Aggregates with server/browser/application provenance | Not health state |
| `daily_usage` | Legacy aggregates labelled `legacy_unknown` | Retained without new writes |
| `academic_glossary` | One versioned JSONB university terminology record | Model context and cache version |

State/usage tables contain no arbitrary source text, translations, prompts, IPs, accounts, model URLs or Access credentials. Configuration uses irreversible fingerprints, which CLI output conceals. The glossary is intentionally public terminology configuration and must contain no private material.

## Health and admission

| Health | Meaning and next action |
| --- | --- |
| `unconfigured` | Supply valid configuration, then restart or explicitly sync it |
| `disabled` | Operator-disabled; `enable` restores it |
| `unknown` | Admit one verification request |
| `healthy` | Use configured concurrency |
| `degraded` | Slow response or first ordinary failure; divert temporarily, then probe |
| `cooldown` | Wait until `next_retry_at`, then allow one probe |
| `recovering` | One probe is running; other work diverts |
| `per_device` | Google is independently controlled in each browser |

Each of `bilibili-35b`, `bilibili-9b` and `ollama` has independent state, permits and cooldowns. The normal recovery path is `unknown → recovering → healthy`. Failed probes remain retryable, with backoff capped at five minutes; successful probes clear current waiting and failure streak without deleting history. Health older than five minutes requires a new single probe. Cache hits are not probes.

`availability` is what can happen now: `ready`, `ready_to_probe`, `waiting_retry`, `busy`, `disabled`, `unconfigured` or `per_device`. Expired cooldown can show `ready_to_probe` without a background write. Reported times are UTC. HTTP 429 honors bounded upstream `Retry-After`; a provider's cooldown does not block eligible alternatives.

Short PostgreSQL transactions and row locks allocate server slots across processes. Inference runs outside transactions. Expired leases are reclaimed and recorded as `expired`; old-generation results cannot replace current state or cache. Started calls retain slots until settlement or lease expiry, including `draining_requests`. A late concurrent success cannot erase a newer failure cooldown.

If a configured database is unavailable, server-provider admission pauses while browsers can still use Google. Without a database, coordination is process-local. Requests or explicit probes drive recovery; no polling daemon runs.

## Commands

```sh
pnpm translation:status
pnpm translation:status --json
pnpm translation:manage attempts bilibili-35b
pnpm translation:manage history bilibili-9b
pnpm translation:manage retry bilibili-35b
pnpm translation:manage probe bilibili-35b
pnpm translation:manage sync-config bilibili-35b
pnpm translation:manage disable bilibili-9b
pnpm translation:manage enable bilibili-9b
pnpm translation:manage configure bilibili-35b --timeout-ms 5000 --slow-ms 4000 --cooldown-ms 30000 --concurrency 2
pnpm translation:manage attempts ollama
```

`status`, `attempts` and `history` inspect metadata. `attempts` lists the latest 30 calls. `retry`, `enable`, `disable` and `configure` change state/policy; `probe` makes one real external model call. `sync-config` explicitly replaces the current shell's configuration fingerprint; restart all website processes afterward. Read-only commands and ordinary state changes never implicitly register shell credentials. A probe requires a matching fingerprint.

Policy bounds are timeout 500–8000 ms, slow threshold 250–8000 ms, cooldown 1000–300000 ms and concurrency 1–8. Environment defaults: Bilibili 35B is 5000/4000 ms, 9B 4000/3500 ms, both concurrency 2 and cooldown 30000 ms; NAS is 6000/2500 ms, concurrency 1 and cooldown 30000 ms. Initial defaults use the environment variables listed in [translation configuration](translation.md#server-providers-and-configuration). After registration, database scheduling policy survives restarts; use `configure` to update it. Bilibili endpoint/models are fixed; NAS URL/model/credentials stay environment-managed. `BILIBILI_TRANSLATION_ENABLED=false` disables both Bilibili adapters.

Configuration, enablement and retry changes advance `generation`, fence old admission/outcomes and record provenance. Old-configuration workers require restart. Google has no global retry/disable switch: each browser owns its probes and cooldown. Browser sequence numbers reject duplicate/out-of-order reports, and reports never control another device.

## Academic glossary

`osu_translation.academic_glossary` has one `id='university'` record, a revision, JSONB `entries` and update time. Revision 0 resolves to the built-in vocabulary; versions use `academic-v1:REVISION`. The public `GET /api/translate/glossary` only reads this snapshot. No public HTTP write endpoint exists.

```sh
node scripts/translation/glossary.mjs seed > academic-glossary.json
node --env-file-if-exists=.env.local scripts/translation/glossary.mjs show > academic-glossary.json
# Edit the local entries while retaining the exported revision.
node scripts/translation/glossary.mjs validate academic-glossary.json
node --env-file-if-exists=.env.local scripts/translation/glossary.mjs apply academic-glossary.json
```

`seed` prints built-in revision 0; it does not seed or overwrite a live database. For an existing installation start with `show`, not `seed`. `show` is read-only. `seed` and `validate` need no database; `show` and `apply` require `DATABASE_URL`. The CLI reads local files only and does not download operator input.

A file contains its exported `revision` and `entries`, with 1–128 terms. Each entry allows only `en`, `zh` and optional `note`; both terms are nonempty, at most 80 characters each, and the note at most 240. Terms/notes are single-line, reject control characters and markup delimiters, and English terms are unique ignoring case. Serialized entries are capped at 32 KiB; the input file permits an additional 2048 bytes for snapshot metadata.

`apply` validates the full replacement first, then performs one conditional atomic update against the exported revision, incrementing it. A stale revision fails without a partial write: export again, reconcile edits, validate and retry. Server/browser cache keys include version and context; cached redisplay forces a version check. Browser metadata failures keep the last valid snapshot. Normal refreshes reuse up to 15 seconds of metadata; changes are request-driven, not immediate push delivery.

## Views and retention

```sql
SELECT provider,execution,health,reason,availability,active_requests,
       consecutive_failures,next_retry_at,last_success_at,last_failure_kind
FROM osu_translation.v_provider_status ORDER BY priority;
SELECT * FROM osu_translation.v_daily_attempts ORDER BY day DESC;
SELECT * FROM osu_translation.v_daily_routing ORDER BY day DESC;
SELECT id,revision,updated_at FROM osu_translation.academic_glossary;
```

`v_daily_attempts` separates actual reported calls from routing decisions such as cache, shared, busy and circuit. Legacy data remains `legacy_unknown`; do not infer old execution location. Google observations cover the latest 30 minutes and are not a global service measurement.

Request-driven maintenance retains attempts 30 days, transitions/counters 90 days and anonymous browser observations one day. `TRANSLATION_USAGE_ENABLED=false` stops historical summary counters, not necessary state/audit or glossary reads. Glossary configuration is persistent and must be included in domain backups.

Failure kinds include `auth`, `rate_limit`, `network`, `http`, `invalid_response`, `timeout` and `lease_expired`. For NAS Access authentication, verify both `KJCH_AI_SERVICES_CF_CLIENT_ID` and `KJCH_AI_SERVICES_CF_CLIENT_SECRET` and the Service Auth policy; redirects and HTML login pages are failures. A Tunnel 502 after successful Access authorization indicates connector-to-Ollama connectivity rather than model health. Do not publish credentials or source payloads during diagnosis.
