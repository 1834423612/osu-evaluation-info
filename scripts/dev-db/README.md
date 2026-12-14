# Local planning reference

The default `pnpm dev` sandbox uses synthetic fixtures. Its course catalog, accounts,
mail and analytics remain isolated when you opt into the academic reference.
The reference archive is a separate local input. The launcher never downloads it.

## Enable release02

Use Linux or WSL with PostgreSQL 18 client tools on `PATH`. Set the variable in the
shell that starts the launcher. Replace the example with the absolute path to a
local copy of the archive.

```sh
export WAHO_PLANNING_REFERENCE_DUMP=/absolute/path/osu_planning_reference_20261212-release02.dump
pnpm dev
```

Use `pnpm dev:db` in the same shell for a one-time preparation. To remember an
archive, export the variable as above, run
`pnpm dev:db --default-reference`, then `unset WAHO_PLANNING_REFERENCE_DUMP`.
The verified archive path is saved in the checkout's private
`reference-default.json` only after successful preparation. Both launchers now
reuse the path. A missing or changed file fails before switching databases.

New synthetic and reference generations use separate local PostgreSQL directories.
You can prepare the other mode while this one is running. Its new default takes
effect the next time you start the development server. Stop the existing session
before opening a new one in the same checkout. A matching older generation
remains in its existing directory. Preparing a mode never switches a live session.

An explicit variable always wins. Run `WAHO_PLANNING_REFERENCE_DUMP='' pnpm dev`
for one synthetic session, or `pnpm dev:db --default-synthetic` followed by
`unset WAHO_PLANNING_REFERENCE_DUMP` to persist that choice. The previous
generation is retained. Tests with a temporary database ignore the saved path.
See the [developer walkthrough](../../docs/development-tools.md) and the
[reference guide](../../docs/planning/reference.md).

The launcher checks the exact dump size and SHA-256
`688ab94eed7228a3a8ed12dac40420245b60c749b72b00daa4f730377bbba487`.
The release hash and seed files identify the local database generation. Restore
uses a private Unix socket and a single transaction scoped to
`osu_planning_reference_20261212`. Next keeps its local loopback connection.
Regular planning backups cover the selected planning schema only.

## Verify and recover

Look for `Verified osu-ref-20261212 release02` in the launcher output. The startup
check covers the edition ID and assembly time, 784 programs, 2,111 versions, the
counts of 83 tables, 68 views, 150 indexes and three functions, plus a digest of
all per-table row counts. With the app running, open
`/api/planning/reference?view=index` on the local dev origin and check for edition
`20261212-r02`.

A failed restore rolls back its transaction and prevents startup. Correct the
problem and retry with the same variable. A missing or incomplete edition is
restored on startup. Keep custom views and other dependent objects outside this
managed dataset because they can block replacement. A wrong dump is rejected
before the cluster starts.

With the variable set, run the following tests to exercise temporary clusters,
a failed repair and retry, and restoration of a planning backup into an empty
database.

```sh
node --test tests/development/planning-reference.test.mjs tests/development/planning-backup.test.mjs
```
