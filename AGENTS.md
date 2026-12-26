<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Working in WahO!

Follow the user's branch, scope and release instructions. Check the current branch,
uncommitted work and divergence before choosing a base. Preserve unrelated edits.
Use the Node version and pnpm release in `package.json`.

## Working with agents

Use the project’s GPT-6.3 Astra defaults. Keep a focused change in one thread.
For independent investigations or separable work, delegate in parallel when it
reduces uncertainty or elapsed time. Assign an outcome, boundaries and a way to
check the result. Give each edited path one owner at a time. Keep shared contracts,
migration order, integration, commits and publication with the lead.

Use `waho_data` for database and planning evidence, `waho_ui` for interaction
verification, and `waho_review` for an independent defect review. Pick only the
roles useful to the task. The lead can implement while they investigate. Return
reproducible findings, affected paths and uncertainties. Recheck disputed claims
against the running application, source or a regression test.

## Verification

Run the smallest checks that can falsify the change, then cover affected flows.
Reproduce intermittent failures with timing, concurrent actions or stale state.
Use `pnpm dev:db` with synthetic fixtures. Register routes in
`scripts/dev-db/scenarios.mjs`, include permissions and missing data, and keep
development isolated from production databases, mail and analytics. Keep durable
regressions in the repository and inspection artifacts outside it.

For interface changes, use `PRODUCT.md`, `DESIGN.md` and the applicable interaction
patterns. Inspect the rendered result on phones and desktop in English and
Simplified Chinese, including long data, keyboard focus and recovery. Place
Tailwind utilities on elements and keep variants in their components. Use shared
controls, Iconify and the documented type scale. Reserve global CSS for theme,
base and browser behavior. Keep actions concise and explanations contextual.

## Data contracts

- **Investigate each historical class conflict.** Keep both source strings and
  leading and trailing zeros. Match term, campus and class number against the
  original files. Open the OSU schedule and linked details, then check effective
  dates in Registrar changes and bulletins. Never infer aliases from titles,
  credit exclusions or numeric similarity. Record the evidence and decision in
  the [history review log](docs/catalog/history.md#reviewing-conflicting-classes).
  Restore a verified class once for display only. Recheck changed evidence.
  Keep unresolved cases isolated and review decisions out of planning and audits.
- Keep browser favorites in one IndexedDB workspace transaction via
  `withSavedMutation`. Re-read synchronously inside it, preserve all four kinds
  and v2 collection metadata, and acknowledge only after commit. Sync callbacks
  already hold the transaction. Respect capacity and the storage guard. Private
  collections stay out of public exchange snapshots.
- Preserve source identity and scope. RMP bookmarks use `rmp:<profile-id>`.
  Similar names and review labels do not establish official teaching assignments.
  Keep audit versions distinct from sample schedules and use the requested
  campus, term and career when resolving credits. Never infer a student's
  completion from a public requirement or an example.
- Use domain namespace helpers and a dedicated schema-scoped authentication pool.
  Use `osu_identity` for accounts and personal data, `osu_analytics` for optional
  analytics, and `osu_diagnostics` for reports. Use `_dev` locally. Cover new
  storage in initialization, backups, retention and tests. Plan for existing data,
  bounded locks and a rollback path.
- Protect drafts across dismissal and navigation. Exclude filters from dirty
  fingerprints and clear guards after persistence or unmount. Require a verified
  account and `requireInstitutionalIdentity` on first-party publishing routes.
  Mailbox control does not establish enrollment.
- Project only explicitly public author fields through an allowlist such as
  `publicAuthor`. Keep identifiers, non-public email, IP, device data, credentials,
  audit records and personal academic history private. Separate security records
  from optional telemetry. Document actual collection, encryption and retention.

## Documentation

Keep public guides in English and Simplified Chinese with matching links, commands,
source boundaries and dates. Update both indexes when guides move. Document test
purpose, flags, services and side effects in both testing guides. Run
`pnpm lint:docs`. Keep machine paths, credentials, session identifiers and local
evidence out of public documentation.

## Git commit scope

Use focused Conventional Commits such as `fix(saved): await the workspace commit`.
Include feature tests with the behavior. Separate independent changes, shared
regressions and documentation. Stage only the intended paths or hunks.

## Releases

Follow [the release guide](docs/releases.md) for a verified main-branch result
unless the user sets another boundary. Before publishing, run `pnpm test`,
`pnpm lint`, `pnpm typecheck`, `pnpm build` and relevant integration and browser
checks. Report any omitted external checks. Required failures block release.

Historical tags can carry superseded numbers. Bump PATCH for fixes and MINOR
for compatible features. Reserve MAJOR for a documented break in the public
product contract. Version private backups and write guards independently.
Align the package and both histories,
document migrations, publish the exact verified main commit and preserve existing
tags. Use the version tag as the GitHub Release name and an H1 feature title with
bilingual notes in the body. Verify the remote tag, body, Latest status and actual
deployment separately.
