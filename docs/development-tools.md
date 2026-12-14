# Development tools and local data

English · [简体中文](zh-CN/development-tools.md)

## Local database and live comparison

Open `/lists` to browse the public originals. The 40 list records include private drafts, independent forks, contributions and three lists available for recovery. The public guide at `/lists/12345678-1234-4234-8234-123456789abc` has separate discussions for the list and its courses. Compare course and section folders against faculty and syllabus folders in the saved-items picker. Use `/rmp/123` to check the difference between interactive votes and the read-only RMP counts. The two queues at `/admin/community` and `/admin/feedback` include moderation, seven reports and associated context.

Use Node 24 and a non-root account. Run `pnpm install --frozen-lockfile` and `pnpm dev`. The launcher starts a password-protected PostgreSQL 18 instance on loopback, runs the existing migrations and loads synthetic data. It replaces database and service settings in the child process only. A remote `DATABASE_URL` in `.env.local` is never a fallback. Starting `next dev` directly without the isolated configuration is blocked. Deployments still use the ordinary production API and database settings.

- Open **DEV** in the navigation on localhost, a private LAN address or your Tailscale address. Alex is an administrator, Jordan and Sam are students, and Robin lacks institutional verification. These buttons use real account sessions on the local server. The test database checks administrator roles even on loopback and Tailscale connections. Guests and ordinary students cannot read the moderation queues. The launcher checks the socket peer, host, port and HTTP origin. Anyone on a trusted network who can reach the dev server can sign in to these synthetic accounts, including the test administrator. Keep dev ports off public networks. Use `pnpm dev -H 127.0.0.1` to bind only to loopback and skip automatic sharing. Check for any pre-existing Tailscale Serve forwards separately. No sample password is sent to the browser. Sample mail, production account pairing, live translation credentials and Umami are disabled.
- Try Columbus MATH 1151, class 12345 in Autumn 2026, CSE 2221 or PSYCH 1100 in Columbus and Mansfield. Open `/rmp/123` or syllabus `example123`. Test seat availability, revisions, previous terms, instructor reviews, mapping decisions, conversion history, plans, SSLE, calendars, shared collections, transfers, analytics and diagnostics. Use the account sync controls to preview cloud favorites. Existing fault and empty-state switches remain available.
- Open **DEV** and select **Sample history · resets on reload**. Visit `/history` to explore five searches and four course visits across dates and campuses. Changes to these entries and to the recording switch stay in memory. Reload to recreate the sample or turn it off to restore your own browser history, preference and last search. This option only appears with the local sample database outside factory mode.
- **View live** opens the local UI on a separate port. Phones keep the same private hostname. WSL can forward both ports over Tailscale. Existing Serve listeners are preserved. Only allowlisted public reads reach the production API, including validated course-summary batches. Queries on this screen go to live services. Login, user uploads, private links, administration and writes stay blocked. No browser cookie or bearer token is passed upstream. Unpublished pages have no production equivalent. Use **Back to local** to return to your editable samples.
- Stop the server using a given database before preparing that database with `pnpm dev:db` or selecting a fresh generation with `pnpm dev:db:reset`. Under `~/.local/share/osu-eval/<checkout>/pg18/`, new clusters use `synthetic/data` or `reference/data`. Existing matching generations can still use `data`. Reopening the same seed version reuses edits. Changed fixtures or migrations select a separate database after all checks pass. Old generations are retained locally and account sync IDs change on reset. Stop the server before switching branches.

### Rehearse the complete workflow

1. On a clean generation, Alex can compare an edited fork with its source. The statistics and programming guide has incoming changes with two conflicts. The programming self-study and section-comparison examples exercise history and editing. Jordan owns the first-year science guide. Sam has a separate public adaptation. Robin has a draft and can test the unverified publication boundary.

   Open `/lists?scope=trash` as Alex to recover a private copy of the statistics and programming guide. Its original remains public. Jordan has a private music list to restore. Sam has an archived public list saved by Alex. Choose a visibility on recovery and confirm that the link is unchanged. These are disposable practice records.
2. Open the cloud plan for Jordan and inspect the reference version. The archive contains Information Systems, AU2022, with ECON 2002.01 planned for Spring 2027. Try CSE 2123 and the conditional STAT 1430.01 recommendation. Switch to the lighter scenario to see how a grade or placement check affects the semester. Sam has another version and Alex has an alternate degree scenario. A user must load the sample backup to put it in the local planner.
3. Add MATH 1151 in one term, select a term label in its discussion, change term on the same campus and check that the comment and vote remain. Try comment translation in either language. Seeded translations run locally. Inspect the separate guest and student paths, an inactive calendar, a combined calendar subscription and a pending transfer.
4. The launcher's six scenarios have minimum counts for every stateful route. Fixtures include local encrypted audit examples for comments, votes, lists, diagnostics, feedback, calendars, transfers, pages, plan links and collection links. The test identities and provider observations are synthetic. The local browser does not contact external IP services, live translation or the production photo directory.

5. In Alex’s DEV panel, open the device transfer exercise. On the transfer page clear the selection and pick one saved item Jordan does not have, such as CSE 2231. If needed, save MATH 1151 in term 1262 from the exercise first. Create a temporary transfer. In a private window open `/transfer` on the same origin, sign in as Jordan through DEV, enter the new six-digit pairing code, request access and leave the tab open. Compare the confirmation numbers before granting access as Alex. Return to Jordan’s tab to receive and save the selected favorite. Both the pairing code and the approval request last at most ten minutes. Creating another transfer uses quota even after a code expires.

### Choose the reference for this checkout

A new checkout starts with two synthetic programs. The optional [reference archive](planning/reference.md) provides the verified program and sample material. Its selection is private to the checkout. It has no effect on hosted services, other checkouts or independent test clusters.

```sh
export WAHO_PLANNING_REFERENCE_DUMP=/absolute/path/osu_planning_reference_20261212-release02.dump
pnpm dev:db --default-reference
unset WAHO_PLANNING_REFERENCE_DUMP
pnpm dev -H 127.0.0.1
```

New synthetic and reference generations use separate PostgreSQL directories. An existing matching generation stays in its original location. You can prepare the other mode while the current one is running. The new default takes effect on the next restart. Run `WAHO_PLANNING_REFERENCE_DUMP='' pnpm dev:db` to prepare the synthetic generation once, or `pnpm dev:db --default-synthetic` to make it the default. An explicit environment variable overrides the saved selection. The local data still uses fictitious people, schedules and class availability. No reset is necessary.

### Starting and restarting

Run the commands from the checkout in the environment where its dependencies were installed. With a WSL checkout, run both install and dev in the same WSL distribution. If another dev process already owns the checkout and its database, the launcher prints its address and process ID. Open that address or stop the original process with Ctrl+C before restarting. Each running checkout needs its own development server and database. Keep PostgreSQL data and lock files intact.

Use `pnpm dev --no-tailscale` or `pnpm dev -- --no-tailscale` to skip discovery and automatic forwarding. The regular LAN listener remains enabled unless you pass `-H 127.0.0.1`. Existing Serve settings are left alone. Read-only preview from a LAN or tailnet address needs the default network launch.

The development server disables Turbopack's persistent filesystem cache so a tab can reconnect after a restart without repeated reloads. The isolated sample database allows more frequent session reads at `/api/auth/get-session` during multi-tab checks. Login and email verification keep their existing limits. If rapid account changes reach the sign-in limit, DEV shows when you can retry. Switching resumes automatically when that time arrives. You can open the read-only preview while waiting.

For each new domain, add a seed module under `scripts/dev-db` and register its routes and minimum row counts in `scenarios.mjs`. Exercise distinguishable data, empty states, ownership and permission differences. See [testing](testing.md) for the required checks. Keep all seeds independent of production exports, credentials and personal information.

## Opening the tools

Development builds put **DEV** in the navigation. In a modal, the launcher moves inside the active focus scope. Escape closes the tools before the underlying dialog and returns focus to the launcher.
Production builds hide it. Tap the frog logo in the header or footer seven times
to open it again; `Ctrl+Alt+D` also opens it. Consecutive taps must be no more than
700 ms apart. A pause resets the count; a toast appears after the third tap.
In the local sandbox, closing the panel keeps the launcher available. Outside the sandbox the close button hides it for the current tab.

Production tools require a server-side environment variable:

```dotenv
DEV_DEBUG_KEY=your-private-maintenance-key
```

Set this in the deployment environment or your untracked `.env.local`, then
restart the server. Never prefix it with `NEXT_PUBLIC_`. An empty value leaves
production tools locked. The browser submits the key to a same-origin endpoint;
the server issues a signed, HttpOnly, SameSite cookie valid for eight hours.
Requests that bypass server caches require that cookie. The key is not included
in the JavaScript bundle or diagnostic export. The unlock endpoint bounds request
size and rate-limits attempts per server instance.

## Available controls

| Control                         | Effect                                                                                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bypass app / HTTP caches        | Ignores application result caches, requests `no-store`, and bypasses supported server result caches after authorization. In-flight deduplication, rate limits, and provider health protections remain active. |
| Factory preview                 | Reads and writes a temporary, empty profile in memory. Real favorites and preferences remain in local storage. A reload resets the preview; disabling it restores the real profile.                           |
| Repeat translation guide        | Gives the translation guide a temporary state so it can be tested repeatedly without changing its real completion flag.                                                                                       |
| Repeat language notice          | Replays the initial language suggestion after a reload.                                                                                                                                                       |
| Exclude this session from Umami | Enables Umami's opt-out marker and blocks app tracking. Turning it off restores the previous opt-out preference.                                                                                              |
| Outline layout boundaries       | Shows element boundaries to find spacing and overflow problems.                                                                                                                                               |
| Simulate failed requests        | Rejects application fetches so empty, error, and retry states can be inspected. Authentication requests remain available.                                                                                     |
| Request delay                   | Adds 0, 800, or 2,000 ms to fetches. Cancellation remains supported.                                                                                                                                          |
| Refresh data                    | Reloads the page and resets browser memory caches.                                                                                                                                                            |
| Upgrade local data              | Runs the registered local-data migrations and reports merged/removed entries.                                                                                                                                 |
| Clear derived caches            | Removes registered, rebuildable directory data; retains saved items and preferences.                                                                                                                          |
| Export saved data               | Downloads the real local profile, including while a factory preview is active. Debug session records are excluded.                                                                                            |
| Export diagnostics              | Downloads build, browser, viewport, storage key names, and recent request paths/statuses/timings. Data values, request bodies, query strings, cookies, and the maintenance key are excluded.                  |
| Restore normal mode             | Disables testing flags and reloads.                                                                                                                                                                           |

Flags are scoped to the browser tab. Some controls reload immediately so existing
components and caches cannot retain the previous test state. The tools scroll within their own panel. The Chinese translation guide waits for a visible translation button and uses space in that toolbar on course descriptions. Close the hint to skip the guide.

Cache bypass applies to application data and HTTP fetches. Browser-managed Chrome
translation models and static asset caches remain under the browser's control.
A factory preview does not erase downloaded models.

## Automatic storage upgrades

`src/lib/preferences/storage-migrations.ts` registers the purpose and current
version of each supported storage family. Initialization checks local and session
storage once per page load:

- Merge older favorites by identity, including nested instructor/course links.
  Current scalar fields take precedence; distinct entries are retained.
- Preserve valid language, translation, and enrollment-watch preferences.
- Delete superseded directory caches and old mascot session choices. Prune invalid
  or more-than-30-day-old directory snapshots.
- Write and verify the merged destination before removing an older source.
- Preserve unknown keys, future versions, corrupt important records, and source
  records when a write fails. Other applications' data is untouched.

Add an explicit migration when a future schema changes field meanings; a version
number alone does not justify deleting user data. The registry deliberately
distinguishes important preferences/favorites from rebuildable caches.

## Course card insights and metadata

RMP previews load near the viewport, deduplicate identical requests, and batch up
to 24 courses with at most four concurrent repository lookups. The preview query
omits review comment payloads. Tags combine matched course reviews across unique
professors; recent difficulty is weighted by each professor's valid rating count.
The UI shows the sample size, the two-year window, and the nonofficial source.
When there are no recent difficulty ratings, it falls back to valid all-time
ratings and marks the score as possibly outdated. Missing ratings remain unknown.
Tags use seeded, measured word-cloud packing with frequency-based font sizes and
distinct colors. A single translation control replaces all words in place;
global bilingual/replace preferences are preserved. Model selection and automatic
translation remain shared with other snippets. Original words can be restored;
failed group translations preserve the original cloud. Resizing and translation
repack the cloud without dropping or clipping words.

Server-rendered titles and social metadata use English. Browser tab titles follow
the active site language and route, including after client navigation. The
version strip links to the repository's primary branch and shows the first line
of the commit subject, a short hash, and the latest commit time in the browser's
time zone (with a hydration-safe UTC server fallback). The hash
and subject come from Vercel build metadata or the local Git checkout. If Git
timestamps are unavailable, the strip uses build time. Long subjects are truncated.

## Verification

```bash
pnpm test
pnpm lint
pnpm typecheck
pnpm build
```

`tests/catalog/experience.browser.mjs` exercises 320/390/768/1440 px layouts,
original and translated RMP tags, distinct teacher/section save controls, source
badge alignment, language-aware titles and navigation, English social metadata,
and production debug authentication and profile isolation. Run it against a
production server with a disposable `DEV_DEBUG_KEY`; set `GUIDE_TEST_BASE_URL`
and `GUIDE_TEST_DEBUG_KEY` to match. It uses the same external Playwright setup as
the translation browser tests (`PLAYWRIGHT_MODULE` and, if needed,
`PLAYWRIGHT_CHROMIUM_EXECUTABLE`). API data is mocked; production debug
authentication is exercised against the real endpoint.

## Product copy

Use short labels for state, facts and actions in both languages. Keep source and calculation explanations in the methods page or contextual information drawer. A warning should describe a concrete ambiguity or failure.

## Production compiler

`pnpm build` explicitly uses Next.js webpack. On 2026-11-13 the local Next.js
16.4.3 Turbopack production build remained at compilation without a diagnostic,
while webpack completed production compilation and type generation successfully.
The production browser checks use that generated build. Development continues
to use the existing dev command.

## Read-only syllabus structure audit

```sh
node --env-file=.env.local scripts/syllabus/audit-schedules.mjs .cache/syllabus-schedule-audit.json
```

The tool reads retained document versions in batches of 100 inside a read-only transaction. It reports tables, week/date schedules, source fallback and long topics without fetching, remapping or deleting documents.
