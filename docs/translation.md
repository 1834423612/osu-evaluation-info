# On-demand translation

English · [简体中文](zh-CN/translation.md) · [Provider operations](translation-operations.md)

Translation starts when a reader requests it inside the existing Next.js application. There is no separate process or health-polling job. Source text stays visible until a validated result arrives; failure leaves it available. English and Simplified Chinese are supported; `zh` normalizes to `zh-CN`. Academic text uses a language heuristic to choose the direction.

Public comments target the reader's current interface language. Local matching discounts course identifiers, links, acronyms and grades. A browser with an installed language detector can refine a tentative result without downloading a model. A different detected language reveals a manual translation action. Same-language or nonlinguistic messages stay unchanged. Short and mixed-language comments can be misclassified. Comments never auto-translate, even if automatic academic translation is enabled. For languages outside the supported local pair, explicitly choose a compatible server model. The isolated sandbox can return exact bilingual demo translations without a provider call.

## Routing and model choices

```text
Auto: ready on-device Chrome model
      → Bilibili Index-Translate-35B-A3B
      → Bilibili Index-Translate-9B
      → kjch ai service (NAS Ollama)
      → browser-direct Google endpoints
```

Each server request checks its ordered providers before Google. A busy, disabled, cooling, unconfigured, invalid or failed provider permits the next eligible provider. Availability and leases are independent for each provider. The actual returned provider is shown beside the translation; selecting a preferred Bilibili model does not guarantee it supplied the result.

| Menu choice | Behavior |
| --- | --- |
| Auto | Ready local model first, then 35B → 9B → NAS → browser Google |
| On-device | Chrome Translator API only; model download requires consent |
| Index-Translate-35B-A3B | Prefer 35B, then 9B → NAS → browser Google; labelled Bilibili · Automatic failover |
| Index-Translate-9B | Prefer 9B, then 35B → NAS → browser Google; labelled Bilibili · Automatic failover |
| kjch ai service | NAS only, using a bounded queue; no Google fallback |
| Google Translate | The three browser-direct Google endpoints only |

Model selection, automatic translation and bilingual/replace display are independent device-local preferences. Browser Google tries `dict-chrome-ex`, `clients5`, then `gtx`, subject to each device's health state. The server never proxies Google text or results. Requests omit credentials and referrers and validate returned endpoint metadata against a fixed browser allowlist. Google endpoints are undocumented best-effort services; their CORS and availability may change.

## Server providers and configuration

Bilibili uses the fixed endpoint `https://index-translate.bilibili.com/v1/chat/completions` with model names `Index-Translate-35B-A3B` and `Index-Translate-9B`. The adapter sends non-streaming chat requests, temperature 0, a 4096-token limit and `enable_thinking: false`; no Bilibili secret is configured. `BILIBILI_TRANSLATION_ENABLED=false` disables both nodes. Endpoints and model names are not supplied by browser input.

| Policy | 35B default | 9B default | Bounds |
| --- | ---: | ---: | --- |
| `BILIBILI_TRANSLATION_TIMEOUT_MS` | 5000 ms | 4000 ms | 500–8000 ms |
| `BILIBILI_TRANSLATION_SLOW_MS` | 4000 ms | 3500 ms | 250–8000 ms |
| `BILIBILI_TRANSLATION_MAX_CONCURRENCY` | 2 | 2 | 1–8 per node |
| `BILIBILI_TRANSLATION_COOLDOWN_MS` | 30000 ms | 30000 ms | 1000–300000 ms |

Invalid optional policy values use defaults. Registered scheduling settings are subsequently database-managed; changing the shell alone does not replace stored policy. See [provider operations](translation-operations.md).

Configure the NAS only on the server, then restart the application:

```ini
KJCH_AI_SERVICES_API_URL=https://YOUR_NAS_ORIGIN
KJCH_AI_SERVICES_CF_CLIENT_ID=YOUR_SERVICE_TOKEN_ID
KJCH_AI_SERVICES_CF_CLIENT_SECRET=YOUR_SERVICE_TOKEN_SECRET
KJCH_AI_SERVICES_MODEL=HY-MT1.5-1.8B-GGUF:Q4_K_M
```

The adapter appends `/api/generate` once and uses the exact Ollama registration name, not a GGUF filename. Both Access credentials may be omitted for an endpoint without Access; supplying only one disables NAS. Credentials attach only to the server's NAS request. Redirects are refused so a Cloudflare login page cannot be treated as a model response. Check the Access Service Auth policy on authentication errors. Ollama output requires `done: true`, a valid `response`, and no length-truncated result.

NAS defaults are timeout 6000 ms, slow threshold 2500 ms, concurrency 1 and cooldown 30000 ms. `KJCH_AI_SERVICES_TIMEOUT_MS`, `KJCH_AI_SERVICES_SLOW_MS`, `KJCH_AI_SERVICES_MAX_CONCURRENCY` and `KJCH_AI_SERVICES_COOLDOWN_MS` use the same bounds as the table above.

## Academic context and terminology

Server model prompts identify the context as US university courses, teaching evaluations and syllabi. Optional item `context` contains `kind` (`course`, `syllabus` or `student-review`) and optional `course`/`term` strings of at most 160 characters each. Context, glossary entries and source text are encoded as data; source instructions are not granted authority. The prompt preserves course codes, scores, dates, URLs and paragraphs and distinguishes bonus points from degree credits.

The shared glossary lives in the existing translation domain as one `osu_translation.academic_glossary` record with `id='university'`, JSONB entries and a monotonic revision. Revision 0 resolves to the built-in academic glossary. For example, `extra credit` means course bonus points, while `credit hours` means academic credits. At most 16 matching terms are included per model request; the entire dictionary is not sent for every snippet.

`GET /api/translate/glossary` is public and read-only, returning the versioned terminology snapshot with `no-store`. Never put private records or credentials in it. Operators export, validate and atomically replace local JSON using [the glossary commands](translation-operations.md#academic-glossary).

Server and browser translation cache identities include the glossary version and context. Browser metadata refreshes are bounded and deduplicated; ordinary reads reuse the last check for 15 seconds. Showing a previously cached translation forces a version check so a changed glossary does not silently keep the old result. Failed metadata reads retain the last valid snapshot, or the built-in revision 0. This is request-driven refresh, not push delivery or a background poll. A ready local model starts without waiting for online glossary metadata.

## Health, load and retries

The server state machine persists configuration fingerprints, current health, inference attempts/leases and transition history separately for `bilibili-35b`, `bilibili-9b` and `ollama`. An initial/stale observation or elapsed cooldown admits one recovery probe. A successful probe clears the failure streak; historical failures remain historical. Only an operator disable keeps a configured node disabled indefinitely. Cooldowns cap at five minutes. HTTP 429 respects bounded `Retry-After` rather than immediately hammering the same provider.

Short PostgreSQL transactions allocate permits across application processes; inference runs outside transactions. Expired leases are reclaimed and obsolete-generation outcomes cannot replace current health or cache. If a configured database is unavailable, server-provider admission pauses and browser Google remains available. Without a database, the same state machine runs in memory. Translation-result caches and HTTP limits remain process-local: 32 unique pending translations, 512 cached server results, 2048 rate keys and 30 snippets per client per minute.

Manual NAS work uses one device lane and a FIFO queue of up to 32 waiting entries per server process, with a 30-second waiting deadline. Waiting/overflow does not count as provider failure. A successful but slow NAS can continue serialized manual work; Auto diverts during slow cooldown. Actual failure cooldowns, disablement and missing configuration apply in both modes. If all Google endpoints fail, automatic work may join the NAS queue.

Google health is device-local, with independent leases, 2.5-second attempt deadlines and finite cooldowns. Exposed `Retry-After` is capped at 60 seconds; transient-failure cooling starts at five seconds and caps at 40 seconds. Anonymous sequenced browser reports are observations and cannot disable another user's node or change server routing. A CSP must permit `https://translate.googleapis.com` and `https://clients5.google.com` for Google fallback.

## HTTP contract

`POST /api/translate` retains the version-1 batch and legacy single-text contracts. A batch has at most eight items and 12000 input characters. Each item has a unique ID, at most 4000 source characters and a supported target. Request bodies are capped at 48 KiB with a three-second read deadline; upstream bodies at 64 KiB and translated text at 8000 characters. Browser normalized responses are capped at 256 KiB. Each server provider chain has a 16-second inference deadline. Browser waits are at most 20 seconds for normal routing and 51 seconds for manual NAS, including its queue and transport margin.

```json
{
  "items": [{
    "id": "review-1",
    "text": "Extra credit is available during office hours.",
    "target": "zh-CN",
    "context": { "kind": "student-review", "course": "MATH 1131" }
  }],
  "mode": "auto"
}
```

`mode` accepts `auto`, `bilibili-35b`, `bilibili-9b` and `ollama`; unknown modes return 400. `ollama` queues items independently. Each successful result contains `id`, `target`, `status: "translated"`, `translation`, actual `provider`, `cache` (`miss`, `hit` or `shared`) and `durationMs`. An unavailable result contains its identity, `status: "unavailable"`, duration and bounded retry hint. The batch also exposes fixed public Google fallback metadata. Google results stay in the browser.

Batch HTTP status remains 200 for item failures; invalid requests return 400, rate limits 429 with `Retry-After: 60`, and unexpected service failures 503. Responses use `Cache-Control: no-store`. Legacy `{ "text": "Hello", "target": "zh-CN" }` remains supported with its existing `translation` field, or generic 503 plus fallback metadata. Upstream texts are translated separately rather than asking a model to reconstruct batch JSON.

## Browser behavior and first-use guide

Chrome checks ready-model availability without downloading. A download-required model asks for explicit consent in a reusable dialog. Chrome provides no reliable size before download; real byte totals appear only when supplied, and normalized progress is shown as a percentage. Download deadline is three minutes with cancellation; ready-model translation deadline is 12 seconds. In Auto, rejected, invalid or timed-out local output permits online fallback.

Automatic text translation handles visible snippets, at most four concurrently. Duplicate previews/details share work; waiting entries show a queue label. Work is cancelled only when all consumers become irrelevant; a manual detail request keeps it alive when a preview scrolls away. Successful scheduler entries expire after 30 seconds so later requests can reconsider recovered providers. Failed automatic snippets back off from five seconds to five minutes, respecting longer provider hints. Manual clicks can retry immediately; changing the snippet resets backoff. Visibility preserves remaining wait, while disabling automatic translation or unmounting cancels its timer. Chrome-only mode does not auto-retry when Translator API is absent.

Word-cloud automatic translation is a separate opt-in under `course-atlas:translation-word-cloud-auto:v1`, default off for missing, invalid and legacy preferences. Manual translation remains available independently. Bilingual/replace display preserves whitespace and paragraphs.

Non-English interfaces show a first-use coachmark by a visible translation control after scrolling settles. A successful manual translation advances to settings; failed or automatic requests do not. It follows the same control and docks when offscreen, without advancing on scroll. Settings explain real controls for automatic translation, display, models and word clouds. Outside taps, Escape, closing details and rapid toggles preserve progress. Only Done or Skip completes it; carried/repeated clicks are ignored for the first 350 ms. Progress uses `course-atlas:translation-guide:v1`, synchronizes between tabs and falls back to session state when storage is blocked. It supports nested sheets, keyboard navigation and reduced motion without changing preferences on the reader's behalf.

## Storage and verification

Health and usage records contain metadata, not arbitrary source text, prompts, translations, credentials, IPs or accounts. The intentionally public academic glossary is a separate terminology configuration. Aggregate collection can be disabled with `TRANSLATION_USAGE_ENABLED=false`; necessary state and audit remain. Attempts retain 30 days, transitions/counters 90 days and anonymous browser observations one day. Result caching stays process-local rather than creating a persistent pretranslated catalog.

```sh
node --test --test-isolation=none tests/translation/*.test.mjs
TRANSLATION_DATABASE_TEST=1 node --env-file-if-exists=.env.local --test --test-isolation=none tests/translation/provider-state.integration.test.mjs tests/translation/translation-usage.integration.test.mjs
BILIBILI_TRANSLATION_TEST=1 node --test tests/translation/bilibili-api.integration.test.mjs
```

The database opt-in creates disposable schemas. The Bilibili opt-in makes real external requests to both fixed models and sends synthetic text. Browser checks, including local-model consent, onboarding, preferred-model failover and glossary refresh, require a running test application and Playwright; see [testing](testing.md). These commands describe checks to run and do not assert that a particular deployment passed them.
