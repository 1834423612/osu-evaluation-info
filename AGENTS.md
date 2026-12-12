<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Git commit scope

- Commit every new feature or fix independently after the relevant checks pass.
- Use Conventional Commits with a concrete scope, such as `feat(search): ...`, `fix(nav): ...`, `docs(testing): ...`, or `test(rmp): ...`. Do not omit the type or scope.
- Keep unrelated features, styles, maintenance tools, and documentation in separate commits.
- Stage individual changes when a file contains more than one feature.
- Include feature-specific tests with their feature; keep cross-feature regression suites in a clearly named test commit when appropriate.
- Give each commit a concrete scope and description so its behavior can be traced later.

Store review reports, screenshots and one-off inspection output outside the checkout. Keep reusable regression tests and their run instructions in the project.

## Releases

- Completing a feature or bugfix includes releasing the verified main-branch result according to `docs/releases.md`, unless the user explicitly limits the task or requests a different release boundary. Group related work into a coherent release.
- Run `pnpm test`, `pnpm lint`, and the relevant type, build, integration or browser checks before publishing. State deliberately skipped external-service checks accurately; do not publish after a required check fails.
- Choose SemVer from the changes since the previous release: compatible features increase MINOR, compatible fixes increase PATCH, and incompatible documented HTTP or saved-data/import-export changes increase MAJOR. Use normal numeric components without padding or leading zeroes.
- Align `package.json`, English release history and its Chinese counterpart with the chosen version. Record migration requirements, source boundaries and verification accurately.
- GitHub Release names must equal their version tags exactly, such as `v1.7.1`. Put the descriptive feature title on the first line of the body as a Markdown level-one heading (`# Title`), followed by bilingual update notes. Never append descriptive text to the Release name.
- Publish the tag at the verified commit after it is on the main branch. Verify the remote tag, Release name, body and Latest selection before reporting completion.
- Published version tags keep their original commit targets. Documentation or Release-display-only edits do not require a new software version; update the relevant documentation or Release metadata instead.

## Design system routing

- Read `PRODUCT.md` and `DESIGN.md` before changing product UI; keep their Simplified Chinese counterparts aligned when changing durable guidance.
- Put Tailwind utility classes directly on rendered elements' `className`. Shared component variants belong inside that component; do not add `*.styles.ts`, exported style dictionaries, cross-file class maps, CSS Modules or feature stylesheets for component appearance.
- Global CSS is for theme tokens, base/reset rules and CSS-only animation, scrolling or print/document behavior. Use shared `PageHeader`, `Button` and Iconify primitives, the documented type scale and concrete bilingual copy.

## Product copy

- Use short, concrete labels for state, facts and actions in both languages.
- Do not add routine paragraphs describing search internals, repeating source badges,
  praising features, or asking users to interpret information already marked on each result.
- Show warnings when the current data or action needs one. Put longer source and
  calculation explanations in the methods page or contextual info panel.

## Documentation

- English is the default for `README.md`, `docs/`, and source-content guides. Keep Simplified Chinese prose in `README.zh-CN.md` and the matching `docs/zh-CN/` categories.
- Every public guide must have a language switch and a corresponding Chinese guide. Keep paths, commands, configuration names, tables, caveats, and observed dates consistent between languages.
- Update both language indexes when adding or moving a guide. Fix repository-relative links; never publish local machine paths, temporary evidence paths, credentials, or session identifiers.
- Write documentation for a new reader: state behavior, setup, operations, and limitations directly. Omit conversation history, user instructions, assistant task lists, ornamental filler, and unverified claims.
- Keep historical audits dated and distinguish their observations from current behavior. Do not turn snapshot counts or local benchmarks into current guarantees.
- Document each test script's purpose, how to run it, required services or flags, and whether it can write data or call external services. Update `docs/testing.md` and its Chinese counterpart when tests change.
- Run `pnpm lint:docs` after documentation edits. Keep documentation changes separate from implementation commits.

## Development data

- Add representative local PostgreSQL fixtures with each new feature. Include linked records, multiple states and permission boundaries, and keep empty and error states testable.
- Register new API routes in `scripts/dev-db/scenarios.mjs`, extend seed assertions and run `pnpm dev:db` and the relevant browser checks. Keep fixtures synthetic and isolated from deployed databases, mail and analytics.

## Saved-data writes

- Route browser favorite mutations through `withSavedMutation` in `src/lib/saved/mutations.ts`. Sync-state edit callbacks already hold the same IndexedDB transaction.
- Re-read the workspace inside the synchronous transaction callback. Do not await network requests or UI work while editing; await transaction completion before reporting success or acknowledging transfers.
- Keep all four favorite kinds in one workspace commit. Do not bypass the saved-storage guard or silently evict existing items at capacity.
- Preserve version-2 collection metadata when editing favorites. Private sync items include collections; public exchange snapshots contain only the four favorite kinds.
- Use stable `rmp:<profile-id>` identities for RMP bookmarks. Never merge unverified profiles or infer official teaching assignments from equal names or RMP course labels.
- Keep related account and personal-data features in `osu_identity`: identity, sessions, passkeys, favorites sync, collections, sharing, transfers, principals, and abuse budgets. Use descriptive table names without arbitrary prefixes. Store product/visitor analytics in `osu_analytics` and diagnostic reports in `osu_diagnostics`. Development uses `_dev` schemas. A clearly unrelated feature must have its own schema; closely related features share a domain schema.
- Resolve tables through the domain namespace helpers. Authentication always uses a dedicated schema-scoped pool; never inherit the course database search path. New features must declare their schema in initialization, backups, retention, and tests.

## Drafts and publication privacy

- Use the shared draft guard for editable forms and workspace dialogs. Protect unfinished input on outside click, refresh and navigation; clear guards after persistence or editor unmount. Exclude search/filter-only controls from dirty fingerprints.
- First-party publishing endpoints must require a verified account and call `requireInstitutionalIdentity`. School-mailbox access is not proof of enrollment or official affiliation.
- Build public author data through an explicit opt-in allowlist such as `publicAuthor`. Never expose private account IDs, emails without opt-in, sessions, IP/device context, credentials or audit records through public contribution responses. Keep necessary private security records separate from optional public identity and optional analytics.
- Policies must describe actual encryption, collection and retention. Do not claim end-to-end encryption, universal legal compliance or complete legal immunity without implementation and applicable review establishing it.
