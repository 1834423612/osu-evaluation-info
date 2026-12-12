# Accounts, favorites and sharing

English · [简体中文](zh-CN/user-data.md)

## Course lists and discussions

Open **Saved → Course lists** or **Create course list** on the saved page. Use catalog search or import course and section references from local favorites. Only the selected references are included. Each list has up to 30 groups and 300 entries, with optional notes, one-to-five scores, major, career, year, semester and session. The editor supports emphasis, bold and lists in the introduction. HTML remains text. Use a local Iconify icon or an HTTPS image. Readers’ browsers fetch remote covers directly without the page referrer.

A verified account can save a list or create a private copy. Publishing, proposing changes and commenting require verified school email. Lists use a byline you choose. Comments omit author identity even if your account profile is public. Use **Discuss** in a course, an expanded section, a teacher or review, or a public list and its entries. Read-only RMP counts stay separate from local votes. Click the same vote to clear it. Guests use a signed browser credential and a local random identifier. Independent quotas consider account, device, target and network context. Sharing an IP address does not assign students the same vote.

Saving follows a live reference. Visible detail pages recheck every 10 seconds and galleries every 30 seconds, plus on focus and local tab changes. An unchanged authorized view receives HTTP 304. A private copy is hidden from the original author. Public copies appear alongside the source. Proposals require a separate action. Each merge compares stable IDs against the common snapshot, offers field choices, locks both lists and rejects changed versions. Editing a proposed copy withdraws its proposal. Returning to private ends access for existing followers. Deleting leaves an archive for existing followers. Independent copies keep their own content.

The version model draws on [Spotify playlist snapshots](https://developer.spotify.com/business/documentation/web-api/concepts/playlists), [GitHub fork synchronization](https://docs.github.com/en/pull-requests/how-tos/work-with-forks/syncing-a-fork) and [Git objects](https://git-scm.com/book/en/v2/Git-Internals-Git-Objects). Following stores one relation. Forking points to the same immutable snapshot. An edit stores an ordered manifest and references SHA-256 keyed course facts and annotations independently. This avoids copying all notes when only one score changes. Storage still grows with distinct manifests, entries and retained history.

## Feedback and operations

Open **Guides → Send feedback**, the floating button or a correction or report action. Select up to 12 elements and describe each one. The administrator sees reconstructed geometry and annotations, without raw HTML, live scripts or input values. An error prompt allows local review. Sending diagnostics requires an explicit selection. The report may include trusted ingress IP, browser context, available Umami IDs and up to 96 redacted warnings or errors from the past ten minutes. The request limit is 1 MiB. Leave contact information only if you want a reply. Administrators use `/admin/feedback` and `/admin/community`. Hiding a reported comment is a separate moderation action.

Use PostgreSQL 15 or later. Back up before applying changes. After account setup, preview `pnpm user-data:migrate` and use `pnpm user-data:migrate --apply` for the intended development database. The migrations `20261211_lists.sql`, `20261211_community.sql` and `20261211_feedback.sql` use `osu_identity`, `osu_community` and `osu_diagnostics` respectively, with the usual development suffix. The backup includes these domains. Configure the existing account secret and trusted ingress settings. Do not enable public writes before reviewing moderation access and the notice for your deployment.

Preview `pnpm user-data:maintain` before adding `--apply`. Feedback expires after 30 days. Guest votes expire after 90 inactive days. Removed comments expire after 30 days with their moderation history. Other moderation records expire after 180 days. List revisions expire after 30 days. Maintenance retains every referenced snapshot and blob, including merge bases. Run maintenance periodically to reclaim unreferenced data. See [testing](testing.md#discussions-feedback-and-course-lists).

Favorites work locally without an account. The saved page manages courses, sections, instructors and syllabi together, supports selected JSON export/import, and keeps existing items when importing. Removing selected items offers Undo. Imports exceeding a collection limit fail without truncating the collection. Limits are 100 courses and 200 items in each other category.

## Collections and private backups

The saved page shows compact collection tabs with live item counts. Cards show local storage, confirmed cloud storage and collection membership. **Manage** opens a separate dialog (a draggable bottom sheet on phones), and supports up to 30 named collections, each with 12 flat tags of up to 24 characters. Favorites can belong to several collections without duplication. Search matches item details, collection names and tags. Select the current view, a subject group, or individual cards with a checkbox. Partial selections are marked. Type filters and title/type sorting affect the management list.

Select items to add, move or remove collection membership. Deleting a collection keeps its favorites and offers Undo. Organization follows account sync. Competing edits require a choice; **Keep both collections** retains the cloud version and creates a separate device copy. Reopen a draft if another tab has changed that collection.

**Share this folder** opens a folder-first composer with that folder selected. **Choose sharing contents** starts empty unless items were explicitly selected beforehand. Select entire folders or expand them to choose individual courses, sections, instructors and syllabi; partial folders show a mixed checkbox and selected count. Search does not change the selection. The preview counts unique items, so an item in two selected folders is copied once. **Keep selected folder structure** includes only explicitly chosen folders and their selected memberships, names, icons and tags; turn it off to share the items without organization. Unselected overlapping folders stay private. Empty folders do not publish other favorites. Transfer and ordinary JSON export retain the active collection and explicit selection.

**Export** offers a downloaded collection, a full private backup, or online device transfer without a file. **Import** offers local files, online transfers and share codes. The full private backup saves the current workspace's four favorite categories, cached details, organization and syllabus acknowledgement state. Private backups allow 10 MiB; ordinary exchange files allow 1 MiB. Use **Import**, review the summary and choose **Merge backup**. Existing snapshots and collection names stay; membership and tags form a union. Invalid or over-limit unions fail before the single workspace write. Backups may contain cached contacts: keep them private.

RMP library cards and profile pages support direct favorites. They retain source IDs, ratings and the captured identity state. Equal names do not merge; RMP course labels do not become official teaching assignments. Saved RMP entries link to their profile and support grouping, sharing, sync and Undo.

## Database backup before deployment

Install PostgreSQL client tools matching or newer than the server. Preview with `pnpm user-data:backup --production`; add `--apply` to create a backup. The tool verifies the installation marker and selects exact authentication model names from the configured account schema, excluding development schemas.

Two custom-format archives share one exported PostgreSQL snapshot: personal-data/analytics/diagnostic tables and authentication tables. Authentication tables are excluded from the first archive, so they appear only once. The tool fully decodes both archives without restoring them, records SHA-256 digests and row counts, and restricts file permissions. Credentials pass through child environment variables, never command arguments. Output stays in the ignored `.cache/user-data-backups/` directory; copy it to protected backup storage before changing hosts.

This is a user/account backup; official catalog, syllabus, evaluation, RMP and translation data need separate domain backups. Include `osu_translation.academic_glossary` with translation state and usage; see [translation operations](translation-operations.md). Archive readability is not a restore drill. Test restoration in an isolated database and preserve server secrets before a production rollback.

## Sign in on another device

Registration collects a display name, email, password and email verification code. Sign-in offers password, passkey and email-code methods in that order, with password selected by default; existing accounts created by email code do not have a password until one is set. Passkey sign-in asks for email and device verification, without a password. The server checks that the verified credential belongs to the entered, verified email before creating a session. Password sign-in errors offer the passwordless alternatives; setting or resetting a password requires email verification. Codes use one accessible input with six visual cells, paste support and browser autofill. A verified account can add passkeys and ten recovery codes. A passkey provider may synchronize credentials between devices; browsers supporting cross-device authentication can offer a phone/QR option. Email sign-in works independently of passkey availability. This site does not require a particular authenticator platform.

Email codes expire after five minutes and permit three attempts. The UI enforces a 60-second resend cooldown. PostgreSQL budgets enforce one message per email per minute, six per hour, 30 per network source per hour, and 1,000 globally per hour; authentication also limits verification attempts and source requests. Missing trusted IP metadata uses a shared fallback budget. Throttled responses include `Retry-After`. Passwords require 8–128 characters. Recovery codes are single-use, expire after one year, and are shown only when generated; generating a new set invalidates the previous set. Store the downloaded codes outside the browser. The account page shows passkey creation times in the browser’s local time zone, device/browser information, network IP and approximate network location when available, and permits revoking another device. Browser model information is shown only when the browser supplies it.

## Device sessions

`GET /api/account/devices` is available throughout a valid site session, including sessions older than 30 minutes. It lists that account's active sessions and excludes expired sessions and other accounts. Session bearer tokens stay server-side. Device revocation submits only a session ID; the server resolves the owned token and retains the authentication library's sensitive-action checks.

Passkey and device lists load independently. Failure to list passkeys, or an unavailable optional network-location lookup, does not hide active device sessions. Each account section reports its own error.

## Server setup

Configure the server-only variables in [.env.example](../.env.example): `DATABASE_URL`, distinct random `BETTER_AUTH_SECRET` and `USER_DATA_SECRET` values of at least 32 characters, the production HTTPS `AUTH_BASE_URL`, and `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`. The SMTP sender must be authorized by the mail service. Port 587 normally uses STARTTLS with `SMTP_SECURE=false`; port 465 uses `true`. Certificate validation remains enabled. Changing either secret can invalidate sessions or issued capabilities; preserve them across deployments.

Run migrations with the same credentials and overrides as the application:

```sh
# Production: preview first, then apply.
pnpm account:migrate --production
pnpm account:migrate --production --apply
pnpm user-data:migrate --production
pnpm user-data:migrate --production --apply

# Development uses isolated defaults.
pnpm account:migrate --apply
pnpm user-data:migrate --apply
```

Commands load `.env.local` and `.env`. Without `--apply`, they show a read-only plan. `osu_identity` contains account, session, passkey, favorites, sharing, transfer, principal and abuse-budget tables. `osu_analytics` contains product events and visitor contexts; `osu_diagnostics` contains diagnostic reports. Development uses matching `_dev` schemas. Authentication has a dedicated pool with an explicit schema search path and no table prefix. The namespace helpers resolve domain tables; explicit overrides support disposable integration tests. Ownership markers and checksums protect initialization. Official catalog, syllabus, evaluation and RMP tables have separate domains.

`AUTH_DEV_BASE_URL` defaults to `http://localhost:3000`. When this address uses a loopback host, development trusts `localhost`, `127.0.0.1` and `[::1]` on the same protocol and port. It also accepts same-origin requests from the Tailscale IPv4 range `100.64.0.0/10`, including `100.106.x.x`, for password/OTP login and account-data mutations. The request Host authority and Origin header must match. When Next rewrites the internal request URL to its listen address, the Host header retains the browser-facing authority. Next development assets support this range automatically. Production uses its configured HTTPS origin. Passkeys remain bound to the configured relying-party host and require a browser secure context. Set `USER_DATA_TRUSTED_PROXY_HEADER` only when a trusted proxy overwrites that header and direct access to the origin is blocked. Client-supplied IP headers cannot establish identity.

Missing SMTP disables sending codes; adding environment values is not proof of successful delivery. Check actual delivery with an address you control before enabling registration publicly. No SMTP credentials appear in client bundles or logs.

## Optional account sync

Signing in does not upload or replace favorites. **Set up sync** previews local-only, cloud-only and conflicting items; **Merge & enable sync** opts in. **Merge once** stops after that merge and its conflict choices finish. **Pause** keeps account favorites on the device and stops further upload. Signing out shows the separate guest collection; account copies remain under their own local namespace for the next sign-in.

The server uses per-item versions, account cursors, deletion tombstones and idempotent operation IDs. Independent additions merge. Concurrent changes to the same item require **Keep device** or **Use cloud**. A deletion is a versioned change, so an offline edit cannot silently resurrect it. Syllabus notification acknowledgements travel as exact revision data.

Rechecking an unchanged saved syllabus keeps the device’s check time without queuing an upload or creating a cloud revision. Opening the account workspace clears an old check-time-only conflict after comparing the current saved item with its cloud record, even when sync is paused. Changes to the course, class, latest revision and acknowledged revision participate in sync.

Conflict review compares changed fields and shows device/cloud values, including empty, removed and false values. Collection members and tags identify values present only on each side. Initially three conflicts and two changed fields per item are shown; explicit controls reveal further items/fields, with bounded scrolling for long content. These comparisons help choose the whole item version; they do not introduce automatic field-by-field merges. **Keep both collections** retains the existing collection behavior. All four favorite categories and collection metadata still commit atomically through the saved workspace transaction.

The client persists its outbox in IndexedDB before sending. It debounces changes, polls visible pages every 30 seconds, retries after connectivity returns and backs off failures. An IndexedDB lease coordinates sync across tabs; requests name their expected account and the API checks it against the authenticated session. A response for another account cannot be applied. If the server reports an expired reconciliation cursor, the device retains its changes and asks for a reviewed merge.

Browser storage is required for durable sync. Storage/quota failures leave original snapshots and queued changes available rather than treating them as an authoritative empty collection. Export backups before clearing browser storage. Sync is not an offline backup of every official PDF or the complete course catalog.

## Collection links

**Share** publishes an immutable snapshot of all or selected favorites. Links default to link-only access; their high-entropy capability is in the URL fragment, captured before analytics and removed from the address bar. The browser session retains it for refresh. Public sharing is an explicit choice and additionally issues a six-digit discovery code valid for at most 24 hours. A short code grants access to that public snapshot only; it is not an account login.

Snapshots expire after the selected period (15 minutes to 30 days), defaulting to seven days, or remain valid until revoked. Permanent links, folder metadata and optional author nickname require a verified account and institutional-email verification. A public link remains valid independently of its six-digit code; expired codes are allocated again only when the owner explicitly requests a new code. Owners can copy, replace or revoke links from **Shared links**. Replacing a link invalidates its old capability. An anonymous owner needs the creating browser's cookie; an authenticated owner can manage its account links from other devices. Clearing the anonymous cookie loses anonymous management access.

The share recipient page has a folder directory, content-type tabs and search above the collection. Folder and search filters preserve the selection; visible items can be selected or cleared together. Course cards show their own title once, with in-place details; the toolbar states the total selection and current storage destination. Existing recipient favorites are kept. Public snapshots omit email addresses and the sender's syllabus notification state. Creation retries reuse a request ID, so a lost response does not publish a duplicate. Each owner can keep 20 active links and 10 MiB of active snapshots; each snapshot is at most 1 MiB. Link metadata previews, explicit opens and imports are separate counters; opens and imports are deduplicated by their documented actor/window scope, not claimed as distinct people.

## Local activity

`/history` stores submitted searches and deliberately opened courses in this browser for 90 days, with at most 100 searches and 200 course opens. Reopening an item moves it to the top. History is grouped by local calendar date, searchable by type or text, and can be disabled, cleared after confirmation, deleted individually or in selected batches, or exported as JSON. The homepage shows at most four distinct recent searches in a compact row. Export uses sanitized local URLs and includes all retained entries, independent of the visible filter. Cross-tab edits re-read the latest history inside the shared IndexedDB transaction. Durable writes need IndexedDB and browser storage; export remains available when writes fail. Keystrokes and prefetched courses are not history entries. History is local and is not uploaded by favorites sync.

See [Testing](testing.md) for isolated database tests and mocked browser flows, [Umami analytics](analytics/umami.md) for recording settings, and the dated [design record](design/sharing-sync-analytics.md) for the broader architecture. Design proposals do not imply that every proposed subsystem has shipped.

## Temporary transfers

**Export → Send online** on the saved page sends all or selected favorites without an account. The independent `/transfer` page receives codes and manages active transfers from this browser or account. A transfer defaults to one hour; options are 15 minutes, one hour, 24 hours and seven days. Owners can revoke it. Limits are ten active transfers, 10 MiB total and 1 MiB per snapshot.

A private link carries a high-entropy fragment capability. A six-digit pairing code expires after ten minutes and can only request access: the sender must compare the confirmation number shown on the receiving device and approve that device. A code alone never returns the snapshot. No more than three pending receiving devices are admitted per transfer.

Receiving creates a 15-minute lease, bounded by the transfer expiry, so a second device cannot consume the same transfer concurrently. The same browser can resume or refresh its claim. Selected items are persisted locally before completion is acknowledged. If the acknowledgement response is lost, **Confirm completion again** retries the same claim; it does not import a second copy. Import preserves exact syllabus revision state for new items and keeps existing recipient items. Read-only availability checks do not create an anonymous identity.

## Course and page links

Course cards and detail tabs provide **Share**; public pages also expose a footer share button. A supported device opens its native share sheet; other browsers copy the link. Cancelling the native sheet does not copy anything. If attribution is unavailable, the canonical public URL remains the fallback. The link dialog offers manual copy and a fresh device-share action when a browser requires another gesture.

Attributed `/l/` links record metadata previews separately from redirect opens. Recognized preview bots receive escaped Open Graph HTML; prefetches and HEAD requests do not increment opens. These are request counts, not unique people. Repeated creation by the same owner reuses its canonical target. Links preserve public filters, the exact course/term/campus/detail selection, and reference-topic anchors; paging cursors and credentials are excluded. Private workspace routes are not general public page targets.

A course link retains a small public snapshot without emails, live enrollment or section lists. If its course is absent from the current search result window or search fails, that snapshot opens the existing course drawer while official details refresh normally. The attribution parameter does not become a course filter or alter search counts.

## Browser write coordination

Local favorite actions, imports, removal/undo, syllabus observations and cloud reconciliation share short IndexedDB read/write transactions on the `sync` object store. Each action re-reads the current workspace after acquiring the transaction. The callback is synchronous: network calls and UI waits run outside it. A single localStorage workspace replacement commits all four favorite kinds; existing data is kept when capacity or storage writes fail.

Use `withSavedMutation` from `src/lib/saved/mutations.ts` for UI mutations. Sync-state callbacks already hold the same transaction. Browser storage rejects saved-item writes outside this context. Await completion before acknowledging a one-time transfer or reporting an import as complete. IDB access must be available for coordinated writes; read-only/export operations retain their original snapshots.

## Recommendations and visitor context

The discovery page samples real courses from a published catalog generation, using the most recent evaluation instrument, response-count shrinkage, sample evidence, course information and subject diversity. Unrated courses remain eligible. It supports subject and entity-type filters. Account favorite counts are private: public payloads contain no account counts, even when favorites inform internal ranking.

Normal visits collect a bounded browser context in `osu_analytics.visitor_context`: UA/language/time zone, screen and viewport dimensions, pixel ratio, platform/model when supplied, CPU count, optional memory/network hints, touch, cookie support and display preferences. A server-derived pseudonymous visitor ID is also used with Umami `identify()`. Signed-in context can be associated with that account for its own device list. IP comes only from a configured trusted ingress header; an HTTPS IP lookup supplies country/region/city with a bounded timeout and cache. No GPS, motion, accelerometer, camera, microphone or permission-requesting probe runs automatically. Existing analytics opt-outs, DNT and GPC remain effective. Contexts expire after seven days under the maintenance command.

Implementation references: [Impeccable](https://github.com/pbakaus/impeccable) for interface hierarchy, [Ding](https://github.com/YusufCeng1z/ding) for single-toast behavior, [OWASP password recovery](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html), [Better Auth rate limits](https://www.better-auth.com/docs/concepts/rate-limit), and [Umami identity](https://docs.umami.is/docs/distinct-ids). Existing project components and tokens remain the implementation foundation.

## Selection, draft protection and account boundaries

**Manage** starts selection on the favorites page. **Select this view** preserves choices in other categories; **Compact list** shows short summaries. **Organize selection** opens a dialog only after selection. Its filters determine the items acted on by add, move, detach and remove. New collections can contain the selected items immediately. Collection names truncate in the horizontal strip, with full names available as titles; badges retain counts. Personal tags offer career/year, term/session, requirements/interests and format/planning suggestions. These labels are personal organization, not verification of academic requirements. Collections support locally bundled Iconify-compatible Lucide icons, retained in private sync and backups.

Direct favorite additions open a collection picker after the saved transaction completes. Choose one or more named folders, create a new folder, or keep the item unfiled. Folder membership and a new folder are saved together under the same storage lock. Editable workspace dialogs and account forms protect unfinished input when closing, refreshing or navigating. Browser refresh prompts use the browser’s own wording. Restoring the original selection clears the share draft even if items were toggled in a different order. Completed form values and unmounted editors do not remain dirty.

Account and guest share-management caches use separate keys. An authenticated actor lists only that account’s shares; guest ownership is not implicitly combined. Signing out does not revoke intentionally shared public codes or capability links. A recipient can still explicitly import a valid shared snapshot; the import view states the current storage destination. A share code does not restore an account session. Page/course sharing uses an anchored link-and-copy popover and a success toast; course URLs retain the exact course-opening state.

## Policies and institutional email

Policy content is stored separately under `src/content/legal/en/` and `src/content/legal/zh/`. Fixed routes are `/legal/terms`, `/legal/privacy` and `/legal/security`; each document has a local language switch that does not change site preferences. Registration starts with agreement unchecked; sign-in starts checked. Authentication endpoints require the current policy-version acknowledgment and record the successful account acknowledgment. Production initialization must include `20261115_identity_preferences.sql` before deploying the matching application.

Verified primary `osu.edu` / `osumc.edu` accounts already satisfy mailbox verification. Other verified accounts can bind a secondary mailbox with a five-minute, three-attempt, one-use code. Delivery shares the global/address/source mail budgets and cooldowns. `requireInstitutionalIdentity` is the server guard for first-party contribution endpoints; `publicAuthor` returns only explicitly enabled name, nickname and email fields. The public profile defaults to no fields. Existing RMP reviews are third-party source records; this repository currently has no first-party comment-submission endpoint. New publishing code must invoke these guards and keep private account/security records out of public responses.

The security notice distinguishes password hashing and passkey public-key storage from account-column encryption: ordinary account/favorite metadata is readable by the server and authorized database administrators. It does not claim end-to-end encryption or complete legal immunity. Policy wording was checked against the actual implementation and [FTC privacy/security guidance](https://www.ftc.gov/business-guidance/privacy-security); [47 U.S.C. § 230](https://uscode.house.gov/us/usc/t47/s230/) does not remove intellectual-property obligations. These notices are not a legal opinion or compliance certification.

## Attributed network fallbacks and administration

Without a trusted ingress IP, the browser tries [GeoJS](https://www.geojs.io/docs/v1/endpoints/geo/), [ipapi](https://ipapi.co/api/) and [ipify](https://www.ipify.org/) with bounded timeouts, no cookies and no referrer. Only IP and coarse network place/organization are retained; coordinates from those responses are discarded. Browser-reported values are labeled and never replace trusted security/rate-limit provenance. Server-side lookup of an already trusted public IP has independent GeoIP fallbacks; private and documentation addresses are excluded.

UA Client Hints can add available model, platform version, architecture, bitness and browser version. Browser policy may withhold these values; they are not serial numbers. Context-only telemetry updates associate a new browser visit with the current authentication session without adding a page view. Raw contexts remain subject to analytics opt-out and retention. Admin lists have bounded scroll containers and previous/next pages. Diagnostic summaries include a short report ID and available device/network fields; details offer visual readings and JSON separately.

## Integrity audit (read-only)

Run `node scripts/user-data/audit.mjs --output /private/path/integrity.json` with the configured database connection. The command enumerates all non-system tables, counts rows, profiles declared text-length limits, and validates complete planning/calendar JSON plus cross-references. Each table is read in a read-only transaction with a 20-second statement timeout. Failures are reported as incomplete; exit code 2 means an incomplete or invalid scan. It never repairs or deletes records. The output contains table/column names and aggregate counts, not row contents or account identifiers.

Optional `--plan /private/path/plan.json` validates a JSON planning export as well; supply JSON only, never execute a pasted SQL statement. SHA-256 fields reaching their 64-character limit and two-character academic seasons are expected. A display limit in a database viewer is not evidence of damaged JSONB: check `octet_length(plan::text)`, parse the complete value, and validate references before considering a repair. IDs such as `import-1-document-1` are document references, not URLs.

## Sync controls and status

Account settings control cloud sync for this device globally and separately for favorites/folders, academic plans, and calendars/subscriptions. Pausing preserves existing cloud and local data. Planning and calendars share a backup envelope; uploads preserve the paused domain from the current cloud version, while downloads preserve its local edits. A concurrent edit to the same field pauses planning sync for an explicit local/cloud choice. Favorite conflicts keep their existing item-level review flow. Page status controls show local-only, paused, pending, synced and attention states; account-action feedback uses the global timed toast. Device settings and remembered folders remain account-scoped in browser storage.

Open the sync status control on Saved, Planning or Calendar to review that category on the current page. For conflicting changes, compare the affected item and field with its device and cloud values before choosing a version. Other categories keep their pending decisions. Account settings also provide device-wide controls.
