# Releases and versioning

English · [简体中文](zh-CN/releases.md)

[GitHub Releases](https://github.com/1834423612/osu-evaluation-info/releases) identifies product milestones. Website build information identifies the exact deployed commit separately. Creating a Release does not prove that its code or database migrations have been deployed.

## Version rules

Use `vMAJOR.MINOR.PATCH` for the product, with three unpadded numbers. Apply [Semantic Versioning](https://semver.org/) to the public product contract. A major release requires a breaking change that users or external integrations must act on, such as losing support for existing backups without an automatic migration. Compatible capabilities increment the minor number and reset the patch number. Restoring intended behavior increments the patch number. Keep private schema, file and writer versions separate. Document stale-client checks, rollout order and any migrations regardless of product version.

## Display and publication

The GitHub Release name equals its tag exactly, for example `v1.7.1`. Numeric components have no fixed width or leading zeroes. The first line of the description is the feature title as a Markdown level-one heading (`# Semester planning`); bilingual update notes, source dates, migration notes and comparison links follow it.

Publishing is part of completing a feature or bugfix unless the task explicitly sets another release boundary:

1. Run `pnpm test`, `pnpm lint` and the relevant type, build, integration or browser checks on the release result. Required failures block publication; identify deliberately skipped external-service checks.
2. Compare with the previous release, choose the next SemVer and align `package.json` and both language histories. Include operator actions when a migration is required.
3. Write the feature heading and user-facing changes in the description, with the version-only Release name.
4. Commit and push the verified result to the main branch, then publish its exact commit under the version tag. Check the remote tag target, name, body and Latest selection.

Documentation or Release-display-only edits can update the relevant text without issuing a new software version. Published tags retain their original commit targets. See [contributor release requirements](../AGENTS.md#releases).

## Historical reconstruction

The existing `v1.0.0` and `v1.1.5` tags and release records are retained. Missing labels `v1.1.0`–`v1.1.4` are not evidence of published releases. Subsequent milestones follow main-branch integration order, including merged feature branches. Historical commits retain their original package metadata.

Eight subsequent Release records were reconstructed on November 26, 2026. Code dates below use `America/New_York`; GitHub publication timestamps record the actual time the records were created. These entries summarize source changes, without claiming that every historical checkout was retested or deployed on its code date. The build SHA and build time identify each deployment.

The 2.x correction keeps the original commit, code date and archived package metadata of each release. The earlier signed tags remain as historical references. Product releases now use `v2.1.0` for cross-campus planning (formerly `v3.0.0`), `v2.1.1` for the prerequisite search fix (formerly `v3.1.0`) and `v2.2.0` for schedule and grade features (formerly `v4.0.0`). Use the [latest release](https://github.com/1834423612/osu-evaluation-info/releases/latest) for the current version. Sorting all historical tags numerically will also include superseded labels.

## Timeline

| Version                                                                         | Code date  | Code boundary | Milestone                                           |
| ------------------------------------------------------------------------------- | ---------- | ------------- | --------------------------------------------------- |
| [v1.0.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.0.0) | 2026-11-05 | `d9b53ca`     | Existing initial release                            |
| [v1.1.5](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.1.5) | 2026-11-10 | `357c0c6`     | Existing catalog, translation and interface release |
| [v1.2.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.2.0) | 2026-11-12 | `fb76773`     | Syllabi and reference guides                        |
| [v1.3.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.3.0) | 2026-11-13 | `db4fa24`     | Search, faculty library and archives                |
| [v1.4.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.4.0) | 2026-11-15 | `53f9ea8`     | Accounts, collections and device sync               |
| [v1.5.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.5.0) | 2026-11-17 | `4dd9956`     | Curriculum planning                                 |
| [v1.6.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.6.0) | 2026-11-19 | `1f9c5ae`     | Calendars, subscriptions and sharing                |
| [v1.6.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.6.1) | 2026-11-22 | `246fe50`     | Catalog coverage and search recovery                |
| [v1.7.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.7.0) | 2026-11-23 | `31f380a`     | Independent plans and timetable controls            |
| [v1.7.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.7.1) | 2026-11-26 | `v1.7.1`      | November 25 catalog fixes and release metadata      |
| [v1.8.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.8.0) | 2026-11-26 | `v1.8.0` | Course workspace clarity and audited RMP administration |
| [v1.9.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.9.0) | 2026-11-29 | `v1.9.0` | Consistent interfaces, academic translation and search |
| [v1.10.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.10.0) | 2026-12-01 | `v1.10.0` | Course workspaces and restorable catalog history |
| [v1.11.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.11.0) | 2026-12-02 | `v1.11.0` | Course search, calendar dates and semester planning |
| [v1.11.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.11.1) | 2026-12-02 | `v1.11.1` | Faster catalog coverage validation |
| [v1.12.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.12.0) | 2026-12-03 | `v1.12.0` | Clearer official calendar dates and stable subscriptions |
| [v1.13.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.13.0) | 2026-12-03 | `v1.13.0` | Degree requirement trees and semester planning |
| [v1.14.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.14.0) | 2026-12-04 | `v1.14.0` | Course and instructor search |
| [v1.14.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.14.1) | 2026-12-04 | `v1.14.1` | Saved syllabus sync |
| [v1.14.2](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.14.2) | 2026-12-04 | `v1.14.2` | RMP faculty and course reconciliation |
| [v1.15.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.15.0) | 2026-12-04 | `v1.15.0` | Course reviews, instructor profiles and directory sources |
| [v1.15.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.15.1) | 2026-12-05 | `v1.15.1` | RMP review pagination recovery |
| [v1.16.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.16.0) | 2026-12-06 | `v1.16.0` | RMP binding workspace and scoped AI access |
| [v1.16.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.16.1) | 2026-12-06 | `v1.16.1` | Readable archive downloads |
| [v1.17.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.17.0) | 2026-12-06 | `v1.17.0` | RMP review filters and credential management |
| [v1.18.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.18.0) | 2026-12-08 | `v1.18.0` | Course detail workspace and instructor evaluations |
| [v1.18.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.18.1) | 2026-12-08 | `v1.18.1` | Full source refreshes and per-item timeouts |
| [v1.19.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.19.0) | 2026-12-08 | `v1.19.0` | SSLE dates and class roster archive |
| [v1.20.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.20.0) | 2026-12-10 | `v1.20.0` | SSLE schedule and participating classes |
| [v1.21.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.21.0) | 2026-12-12 | `v1.21.0` | Isolated development database and mobile testing |
| [v1.21.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v1.21.1) | 2026-12-12 | `v1.21.1` | Recovering missing RMP campus profiles |
| [v2.0.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.0.0) | 2026-12-13 | `v2.0.0` | From course discovery to semester plans |
| [v2.1.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.1.0) | 2026-12-15 | `v2.1.0` | Plan your degree across campuses |
| [v2.1.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.1.1) | 2026-12-17 | `v2.1.1` | Search courses by prerequisite |
| [v2.2.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.2.0) | 2026-12-17 | `v2.2.0` | Schedule conflicts and semester results |
| [v2.3.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.3.0) | 2026-12-18 | `v2.3.0` | Guided BDP exports and report management |
| [v2.4.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.4.0) | 2026-12-21 | `v2.4.0` | Major pathways, summer transfer and SSLE roster sync |
| [v2.5.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.5.0) | 2026-12-21 | `v2.5.0` | Four-year plan comparison and semester browsing |
| [v2.6.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.6.0) | 2026-12-22 | `v2.6.0` | Build and compare semester plans |
| [v2.7.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.7.0) | 2026-12-22 | `v2.7.0` | Course alternatives, personal gaps and faster list creation |
| [v2.8.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.8.0) | 2026-12-22 | `v2.8.0` | Class schedules, GPA and navigation |
| [v2.9.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.9.0)   | 2026-12-22 | `v2.9.0`      | Stable semester planning and class schedule previews        |
| [v2.10.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.10.0) | 2026-12-22 | `v2.10.0` | Flexible course lists and schedules linked to your plan |
| [v2.11.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.11.0) | 2026-12-23 | `v2.11.0` | AU 26 evaluation status and more reliable course data updates |
| [v2.12.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.12.0) | 2026-12-24 | `v2.12.0` | BDP audits, report updates and large imports |
| [v2.12.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.12.1) | 2026-12-24 | `v2.12.1` | Choosing a BDP audit format |
| [v2.13.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.13.0) | 2026-12-24 | `v2.13.0` | Campus choices and resumable degree planning |
| [v2.14.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.14.0) | 2026-12-25 | `v2.14.0` | Course choices and cross-campus degree plans |
| [v2.15.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.15.0) | 2026-12-25 | `v2.15.0` | Compare degree plans and check enrollment conditions |
| [v2.16.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.16.0) | 2026-12-25 | `v2.16.0` | Course history and semester planning |
| [v2.17.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.17.0) | 2026-12-26 | `v2.17.0` | Grade comparisons and stable schedule settings |
| [v2.18.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.18.0) | 2026-12-26 | `v2.18.0` | Plan transfers, smart scheduling and bilingual exports |
| [v2.19.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.19.0) | 2026-12-26 | `v2.19.0` | Plan recovery, schedule navigation and course exports |
| [v2.20.0](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.20.0) | 2026-12-26 | `v2.20.0` | Exploration and major changes |
| [v2.20.1](https://github.com/1834423612/osu-evaluation-info/releases/tag/v2.20.1) | 2026-12-26 | `v2.20.1` | History access and batch performance |

## v2.20.1 — History access and batch performance

- Historical course reads recheck database access on every request. Changing roles, restricting columns or enabling row policies cannot expose an earlier cached response.
- Separate simultaneous reads and keep grade bands, citations and marks private to each response. Preserve the latest review and the original spelling of course numbers.
- Reduce repeated evaluation lookups and group records by course before sorting. Imports flag course numbers outside the public search format with the source file and line.

Reviewed December 26, 2026 against the public v2 archive and PostgreSQL 18. No database migration is required. Recheck flagged source rows before importing. To roll back query tuning, restore the earlier query strategy while retaining the permission checks and isolated response objects.

## v2.20.0 — Exploration and major changes

- Browse degrees by six Exploration areas or across all fields. Keep school records, pre-majors and planning goals separate. Search prompts are neutral.
- Plan preparation by campus and term. See which courses depend on changing campus or entering a college or major, including regional completion paths.
- Review prerequisite alternatives, the application window and the three-year sequence for the traditional BSN. OSU confirms admission and degree completion.

Reviewed December 26, 2026 against OSU Exploration and college pages and the release02 directory. No database migration is required. Existing previews recalculate once. Rolling back to v2.19.0 retains saved plans but omits the new Exploration settings and admission checks.

## v2.19.0 — Plan recovery, schedule navigation and course exports

- Delete or transfer plans with timed Undo and a trash folder on this device. Keep the source by default or confirm exactly what to remove after a transfer.
- Switch between plan tools and a pinned schedule header. Navigate pairs of terms, review the schedule at the bottom and see progress while it saves. Mobile sheets follow a drag between compact and full height.
- Keep program choices and scheduling settings per plan. Browse the directory with recorded programs first. Edit subjects and reopen the settings without losing the selected route.
- Choose the saved schedule or current recommendations. Preview PDF by default. Exports include campus and title when known, a site address and a local timestamp in the filename.

No database migration is required. Trash is stored in this browser for up to seven days and eight entries, subject to storage limits. Restore needed items before rolling back to v2.18.0. Saved plans remain readable there.

[v2.18.0 → v2.19.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.18.0...v2.19.0)

## v2.18.0 — Plan transfers, smart scheduling and bilingual exports

- Copy a complete plan to the main plan or another plan, or merge just a timetable, year or semester. Review skipped courses, back up plans and undo the last transfer. The browser remembers the selected plan.
- Simulation prioritizes schedules with open seats. When no complete open schedule fits, compare waitlisted sections and queue lengths. Explore alternatives with fewer campus days or shorter breaks. Saving a schedule never registers you or joins a waitlist.
- Preview a PDF, PNG or JSON from either planner and choose the file language separately. Include completed courses with recorded terms and keep transfer and college notes on separate pages.
- Switch between schedule views and resume the selected position. On reload the planner checks the latest evidence before reusing a matching result in this tab. Edits trigger recalculation. Saving still requires validation.

This version uses existing catalog and enrollment data. No database migration or backup conversion is required. Detailed exports retain v1 and v2. Compact schedules use `waho.semester-plan.v1`. The previous release can read saved plans and backups and ignores the new view preferences.

[v2.17.0 → v2.18.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.17.0...v2.18.0)

## v2.17.0 — Grade comparisons and stable schedule settings

The term grid distinguishes archived schedules, catalog entries and published grades. Archive times use Eastern time. Compare the latest published distribution with earlier terms for the same course and campus. Give recent records more weight or count each reported A–E grade equally. Other marks have their own explanations. Switch between lists and bars without reloading the search. Clearer colors and labels distinguish RMP, SEI and SSLE scores and trends.

Schedule settings stay above the preview. Automatic recalculation keeps the field you are editing in place. Choose **View results** to jump to term loads. The planner checks missing credits against matching fixed-credit catalog entries and restores copied settings when reopening and exporting. With same-season history enabled, two consecutive matching seasons can support a labeled forecast when the catalog lacks that entire season.

The browser remembers history selections, section and evaluation views, syllabus and course list preferences, and the planning export format. Changing the history grid leaves the search term alone.

Verified shared offerings appear by campus, course code and term. Cross-term summaries exclude courses with multiple offering identities. Administrators can compare conflicting sources side by side and reverse individual or batch decisions. Course cards now recheck approved records in one batch, even when both course numbers appear in a search. On December 26, 2026, reviewers restored 34 classes to public history after checking original records. The records covered 31 trailing-zero differences, two course renumberings and one subject code change. Each decision covers one class, campus and term. It grants no degree credit and supplies no planning evidence.

### Deployment and rollback

Back up the identity schema and preview `pnpm user-data:migrate --production`. Check the target and pending changes before running `pnpm user-data:migrate --production --apply` to create `osu_identity.course_conflict_review` and its index. Without the table, the queue is read-only and disputed classes remain hidden. Keep the log if reverting the application. See [review and source records](catalog/history.md).

[v2.16.0 → v2.17.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.16.0...v2.17.0)

## v2.16.0 — Course history and semester planning

Browse past sections, enrollment and published grade distributions across six campuses from summer 2012 to autumn 2026. Select a term to compare counts and follow the original sources. Missing observations stay unknown.

Jump to a semester from the workload chart and review campus changes, alternatives and remaining degree requirements. Opt in to use same-campus seasonal history to break ties between eligible forecasts. The usual planning rules still apply when history is off or unavailable.

The December 25, 2026 audit covers annual bulletins from 2012–13 through 2026–27 and early regional editions. Recover course numbers joined to titles in the PDF and check historical names against the printed edition and page. The current catalog still governs sections, seats and credits.

### Deployment and rollback

Follow [history operations](catalog/history.md) to back up and migrate the separate `osu_history` schema, verify read permissions, then preview, import and check the data. Undo the latest title batch before reversing the base import. Existing personal plans remain compatible.

[v2.15.0 → v2.16.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.15.0...v2.16.0)

## v2.15.0 — Compare degree plans and check enrollment conditions

### Compare plans before saving

Try another term, teaching campus or course combination while keeping your locked courses. If you miss a prerequisite, the planner checks the remaining terms and explains which later courses could be affected. An unfinished search leaves the delay unknown.

Final checks now account for earlier courses and minimum grades. If a required grade is missing, the planner flags it for review. Reports show both the original and proposed terms when you try a move.

### Check the evidence

See earned and estimated credits separately, with a checklist of unresolved requirements and questions you can copy for an advisor. Compare same-season offerings where records are available. Cross-campus permission, section times, linked labs and seat availability are checked separately. A forecast does not guarantee registration or graduation.

### Save and share

The planner checks the selected schedule again before saving. Preview a searchable PDF with source links, a page image or structured JSON. Existing plans and backups remain readable. No database migration is required.

OSU sources reviewed December 25, 2026. Confirm the rules for your audit version and registration term. In a local build, operators can disable comparisons and history first, then return to the single-plan view while keeping validation enabled. See [rollout instructions](planning/reference.md).

[PR #18](https://github.com/1834423612/osu-evaluation-info/pull/18) · [v2.14.0 → v2.15.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.14.0...v2.15.0)

## v2.14.0 — Course choices and cross-campus degree plans

Plan by major builds alternatives and bundles from your audit version and catalog. Try a different term or teaching campus, see the year and remaining flexibility, and check the revised credit load before you save. The checklist groups requirements by progress. Clear matches for completed or in-progress courses are automatic.

The planner keeps explicit settings on this device and recalculates when you return. Matching BDP records move together in a proposed copy. If a conflict prevents a graduation estimate, the planner explains the missing information. Forecasts do not confirm seats or registration eligibility.

Review college entry steps and the official sources. Preview a PDF of the full plan, an image of one page or structured JSON. Next-term search also checks compatible sections and seats, and the academic evidence tools keep reviewed sources separate from new downloads.

OSU requirements checked December 25, 2026. Existing backups and published data remain compatible. No database migration is required for these planner controls. See [academic evidence](planning/knowledge.md) for optional source refresh and publication steps.

### Changes since v2.13.0

- **[Section checks and academic sources · 18 commits including PR #17](https://github.com/1834423612/osu-evaluation-info/compare/v2.13.0...2f6887fa6ffb98ca4a53922ac595ec54fa6dd676)**. Next-term planning allocates courses to compatible requirements, keeps alternate sections available and checks seats only on feasible timetables. Simulation results are rechecked before changing a timetable. The degree solver can try other routes and compare the effect of delaying a course. Catalog lookups retain the campus and publication. Optional evidence links weekly workload to a specific syllabus revision. The importer limits requests, preserves successful downloads and keeps reviewed releases separate. Planning analytics use a public-field allowlist. Tests cover all six campuses and repeatable solver comparisons.
- **[Recovering degree schedules · 11 commits](https://github.com/1834423612/osu-evaluation-info/compare/2f6887fa6ffb98ca4a53922ac595ec54fa6dd676...73cf6465856701bc6e092973cf5054df0482e980)**. Browse the full bilingual subject list and compare teaching campuses. An unsupported future draft can be tried at Columbus or in a later term. Matching BDP records stay together, and inspecting a conflict keeps the working preview in place. Returning to a plan triggers a new calculation from saved settings.
- **[Interactive course choices and exports · 9 commits](https://github.com/1834423612/osu-evaluation-info/compare/73cf6465856701bc6e092973cf5054df0482e980...v2.14.0)**. Search and combine courses, try campus changes, review registration steps and export a checked preview. The admission-source monitor flags changes for review.

[v2.13.0 → v2.14.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.13.0...v2.14.0)

## v2.13.0 — Campus choices and resumable degree planning

BDP import now reads term and profile campuses and supports bulk confirmation. Resolve differences between board and route by semester. Campus changes save to a separate plan to preserve original sections.

Plan by major adds bilingual subject suggestions, quick tags and a preview of the degree requirements and destination for selected links. Resume a preview in the same tab after refreshing or switching views. Program views now align with the mobile navigation.

Checked against BDP exports on December 24, 2026. Existing backups remain compatible. No database migration is required. Review campuses on older plans or reimport the original PDF containing the campus.

[v2.12.1 → v2.13.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.12.1...v2.13.0)

## v2.12.1 — Choosing a BDP audit format

The Official and Planned walkthroughs now mark Expanded with a star. Each format shows its purpose and export options. Choose Expanded with Include all constraints for degree rules and course choices. Add Standard from the same view to check program declarations. Use Compact for a shorter progress summary.

Checked against BDP exports from December 24, 2026. This guide update requires no database migration, backup changes or report reimport.

[v2.12.0 → v2.12.1](https://github.com/1834423612/osu-evaluation-info/compare/v2.12.0...v2.12.1)

## v2.12.0 — BDP audits, report updates and large imports

Import BDP exports together and see which degree OSU lists as enrolled and which you selected in BDP. Each audit includes its applicable GE, world language, civic literacy and graduation requirements. The updated guide covers Student Plan, Official and Planned reports, and transfer transcripts. Expanded choices stay in the tree. Reimporting checks for duplicates, older reports and course status changes. Large selections can be processed in batches and an oversized merge can be saved separately.

Checked against BDP controls on December 24, 2026. Save edits and reload every open tab. Format 8 upgrades backups 1–7, including independent plans, and rejects earlier cloud writers. Reimport the original reports to recover previously missed rows. PDF text, profile details and source filenames stay out of the saved plan. Grades and private backups remain sensitive. No database migration or new environment setting is required. Before rolling back the application, preserve format 8 backups and prevent older clients from overwriting them.

[v2.11.0 → v2.12.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.11.0...v2.12.0)

## v2.11.0 — AU 26 evaluation status and more reliable course data updates

- The SSLE banner distinguishes a delayed report, synchronization and publication. The December 22 report date has passed. A December 23, 2026 check found no AU 26 student results. The site celebrates only after a verified import.
- The roster archive waits for matching spring dates. Catalog and syllabus updates retry unstable pages without combining incomplete snapshots. Refresh open tabs to load the new banner.
- Operators should configure Actions secrets `SSLE_BLUE_URL` and `DATABASE_URL`. The first collector run creates `osu_eval.ssle_release` in the existing evaluation database. No personal data migration or backup conversion is required.

[v2.10.0 → v2.11.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.10.0...v2.11.0)

## v2.10.0 — Flexible course lists and schedules linked to your plan

- Choose a compact list of recommendations or a semester plan. Fill requirements from a major, add selected versions, move an entire semester and preview the same workload chart that readers see. Reference replacements require confirmation. Personal notes and ratings stay attached.
- Switch the class schedule between your main plan and separate drafts. See the source of credits. Review selected sections in semester planning and start simulations with those sections fixed. Confirm before writing back changes.
- Checked on December 22, 2026 against the existing 30 programs and 189 sample versions. These examples do not establish degree eligibility. See the [test guide](testing.md).
- No database migration or backup conversion. Existing drafts without credit evidence use matching catalog records when available. Import a fresh copy to include estimates from the source list. Refresh open tabs before editing new fields.

[v2.9.0 → v2.10.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.9.0...v2.10.0)

## v2.9.0 — Stable semester planning and class schedule previews

- **Planning**. Remove a year from the board, preview affected terms and restore it later. Matching audit copies keep the same hidden status after reordering. Tabs no longer trigger one another's background sync.
- **GPA**. Transfer and exam awards have their own group. The calculator separates OSU hours from earned credit and shows two course-specific rounding examples.
- **Class schedule**. Confirm ambiguous sections in your main plan. Match colors across the weekly grid, online classes and term roster. Zoom in on mobile and opt into room and section details before downloading PNG or Letter PDF.
- **Course lists**. Arrange terms and custom sections together. Build two- or three-course alternatives and see any extra hours. Returning to an open tab keeps the list in place. SSLE reminders use a compact mobile layout.
- **Upgrade**. Save open edits and refresh all tabs. Format 7 reads versions 1–6. The backup and development writers require format 7 even for clears. No SQL migration is needed. Keep format 7 data and pause outdated writers during rollback. See [verification](testing.md).

[v2.8.0 → v2.9.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.8.0...v2.9.0)

## v2.8.0 — Class schedules, GPA and navigation

- Open **Study** for a weekly class schedule, your calendars, semester planning and the GPA calculator. The header adapts to smaller screens. Enabled syllabus choices respond across the whole card.
- Export a week as US Letter PDF or PNG, send busy times only, or create a revocable term link and subscription from your synced plan. No-class dates follow the published academic calendar.
- See term and cumulative GPA, test grades and estimate progress toward a target using Ohio State rules reviewed December 22, 2026. Verify repeats and adjustments against your transcript.
- Existing calendar grants and planning data work without a schema migration. [Verification guide](testing.md).

[v2.7.0 → v2.8.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.7.0...v2.8.0)

## v2.7.0 — Course alternatives, personal gaps and faster list creation

- Review course alternatives, cross-college Surveys and linked course bundles. The December 22 review covers the 30 published majors and 189 versions. The displayed BDP and catalog dates apply. A draft substitution does not confer credit or authorize enrollment.
- Compare individual courses across terms, check remaining work and see what is still uncertain. Start a list with a course or instructor search and review suggested fields.
- Publish the matching PostgreSQL snapshot before updating the app. The [operator guide](testing.md) covers backup, activation and rollback. Existing personal plans keep their original data.

[v2.6.0 → v2.7.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.6.0...v2.7.0)

## v2.6.0 — Build and compare semester plans

- Compare two explicitly selected versions or check a local plan by term. Choose a campus and entry year, read the course key and rename an independent copy. Authors can add semester plans to existing lists or start from a template.
- Course search and semester planning share a detail drawer. Duplicate undated audit observations and repeated section times no longer create extra items or conflicts in unambiguous cases. Feedback and development controls dock after dragging. Selection and confirmation use shared components.
- Publish the December 21 baseline to PostgreSQL before enabling the reader. The [operator guide](testing.md) covers verification, backup and rollback. Private drafts and existing lists remain available. A previous client can drop new study fields or hidden-item preferences when saving. Fisher's Autumn 2027 course list was still pending on December 22.

[v2.5.0 → v2.6.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.5.0...v2.6.0)

## v2.5.0 — Four-year plan comparison and semester browsing

Public pathways now open on a four-year credit chart. Compare two versions term by term to see transfers, summer classes, swaps and schedule changes.

- Jump from a bar to its semester. Review degree areas, original sources, sections and evaluations separately. Check same-season choices before swapping.
- Personal plans, shared plans and community lists use consistent semester and subject marks. Editing and sharing keep their existing behavior.
- The December 21, 2026 collection still covers 189 examples across 30 majors. Terms after Spring 2027 use same-season projections. Transfer credit requires approval. No data migration is needed.

[Planning guide](planning/guide.md) · [v2.4.0 → v2.5.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.4.0...v2.5.0)

## v2.4.0 — Major pathways, summer transfer and SSLE roster sync

Search **Major pathways** in public lists by major, scenario, course number or host section. Compare BDP and GE matches across 189 examples for 30 majors, including 40 summer transfer plans. Switch alternatives, download JSON or save an independent draft.

- Uses the December 21, 2026 catalog, reference edition `20261212-r02` and host listings checked that day. Future OSU terms after Spring 2027 use same-season estimates. Transfer credit needs approval. Reservations award no credit.
- Keep the last complete SSLE roster when the Registrar confirms no publication outside survey windows. Actions now supports a manual read-only check.
- No migration is required. Existing plans, backups and publishing permissions are unchanged.

[Planning guide](planning/guide.md) · [Sync guide](catalog/scheduled-sync.md) · [v2.3.0 → v2.4.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.3.0...v2.4.0)

## v2.3.0 — Guided BDP exports and report management

In **Semester planning → Reports**, select Student Plan, Official or Planned to follow a bilingual walkthrough. Follow the cursor and click indicators. Pause, change playback speed, drag the segmented timeline or step through the controls. Check Version while Standard is selected, before switching to Expanded. The illustrations use examples only.

- Import multiple PDFs together or update one report. Review source details on demand, with personal courses and library references separated from PDFs.
- Confirm the scope before removing a source or clearing the active plan. Private grade notes survive removal of a PDF. Other plans and shared calendars survive a reset of the active plan.
- This release continues the 2.x product line. Workspace format 6 and its write protection remain in effect. No data migration or reimport is necessary.

[Planning guide](planning/guide.md) · [v2.2.0 → v2.3.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.2.0...v2.3.0)

## v2.2.0 — Schedule conflicts and semester results

See which meetings overlap and which sections have no seats. The timetable and section list distinguish time conflicts, full sections, waitlists and unverified availability. Selecting an overlap takes you to the affected sections.

- Mark individual courses or a semester complete. Review exceptions before applying, enter optional OSU final grades and undo manual entries. Credit, course completion and grade requirements are checked separately.
- A new BDP report can confirm an attempt without duplicating it. Review conflicting notes beside the reported result. Grades stay in the private workspace, including backups and account sync. Shared plans and reusable templates exclude them.
- **Upgrade**. Export a private backup and refresh all tabs. Format 6 reads versions 1 through 5 including independent plans. Writers must send `X-Waho-Planning-Format: 6` when replacing or clearing a workspace. Older writers receive `409 planning_upgrade_required`. Existing installations need no SQL migration. During rollback keep format 6 records intact and suspend older writes until a compatible writer is available.

[Planning guide](planning/guide.md) · [v2.1.1 → v2.2.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.1.1...v2.2.0)

## v2.1.1 — Search courses by prerequisite

Select **Prerequisite** and enter `PSYCH 1100` to find courses that list it in the selected term and campus. A previous standalone course code drops out of both the suggestions and the submitted search. Review the published requirement on each result, including alternatives and permission options.

- Course search, semester planning and the course list picker share the same field suggestions and spelling corrections. Course numbers and suffixes stay distinct.
- Look up a misspelled instructor, find saved courses by a compact or reversed code and use the same matching rules when filtering local planning materials.
- Existing installations can keep their current published indexes and saved data. No migration or catalog republish is required.

[v2.1.0 → v2.1.1](https://github.com/1834423612/osu-evaluation-info/compare/v2.1.0...v2.1.1)

## v2.1.0 — Plan your degree across campuses

Choose **Plan by major**, **Check progress** or **Find GE courses**. Set your entry term separately from the first term to plan. Compare staying at a regional campus, moving to Columbus and taking individual classes elsewhere. See where required classes are missing, which terms are projections and which conditions need approval.

- Review Survey, GE, Ohio civic literacy and degree credits alongside the selected program version. Confirmed work and unchosen alternatives stay distinct.
- Adjust workload by course or subject and by how demanding you find math, programming, labs, reading, writing and studio work. Review suggestions before saving. Forecasts can be kept as unlinked drafts in a separate plan.
- Compare 30 AI-designed undergraduate examples with departmental documents. The examples use the December 12 planning edition `20261212-r02` and the December 14, 2026 catalog snapshot. Recheck credits in the selected term and campus. No sample certifies graduation or counts as attendance.
- **Upgrade**. Export a private backup before switching. Reload open tabs and update all writing clients together. Format 5 reads formats 1–4 including independent plans. Send `X-Waho-Planning-Format: 5` on backup writes and clears. A stale writer receives `409 planning_upgrade_required`. Existing installations with release02 need no SQL migration. Preserve format 5 backups and block older writers during any rollback. Do not downgrade saved records.

[Planning guide](planning/guide.md) · [Comparison method](planning/benchmark.md) · [v2.0.0 → v2.1.0](https://github.com/1834423612/osu-evaluation-info/compare/v2.0.0...v2.1.0)

## v2.0.0 — From course discovery to semester plans

Choose a program, audit version, term and campus in **Discover** and **Semester planning**. Compare courses against your progress and preferred workload. Requirements, prerequisites, catalog offerings and department examples retain their sources. Credit calculations use the matching term and campus. The planner flags missing evidence and requirements that need review.

- **Courses and reviews**. Course codes and titles have separate lines. Filters group sections by category. Comments and votes follow the full course number across terms on the same campus. Add an optional term label or translate a comment on demand. RMP totals are read-only. Discussions, local voting and site feedback have distinct controls.
- **Lists and saved items**. Share general recommendations or a term-specific list. Fork a private copy, compare versions, propose changes, resolve conflicts and restore history. Confirm the original or copy before deleting. Undo immediately or recover a list from Trash for 30 days. Review your default nickname, attribution and sharing scope before publishing.
- **Calendars and sync**. Inspect and edit events, reminders and sharing. Review saved groups, imports and multi-device conflicts by category. Local development supports an isolated database with synthetic examples.

### Sources and limits

Edition `20261212-r02`, assembled on December 13, 2026, covers 784 programs, 2,111 audit version labels and 733 example records. There are 784 observed trees, including 102 program cases held for review. The other 1,327 version labels have metadata only. Examples may reuse sources and have no verified one-to-one mapping to audit versions. Personal progress stays separate. Confirm graduation requirements through an official university audit.

### Upgrade and operations

1. Export a plan backup first. The new client imports formats 1–3 and writes format 4. Refresh open tabs. Custom clients must send `X-Waho-Planning-Format: 4` when writing or clearing cloud or paired plans. Keep the format 4 write guard during rollback.
2. When upgrading from v1.21.1, back up and test restoration. Check the separate academic edition and preserve existing keys. Review the eight migrations with `pnpm user-data:migrate --production`, apply with `--apply`, then confirm zero pending migrations. Verify database TLS, trusted proxy settings and retention policies before rollout.
3. Publication security records are separate from optional analytics. When IP lookups are enabled, browsers contact the providers directly. See [user data](user-data.md), [planning sources](planning/reference.md) and [database operations](database-review.md).

[v1.21.1 → v2.0.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.21.1...v2.0.0)

## v1.21.1 — Recovering missing RMP campus profiles

The weekly Rate My Professors refresh now checks for missing profiles when a campus search repeats teacher IDs across pages. It verifies each recovered profile against current RMP results and retries with different page boundaries if needed. Profiles with no reviews are included.

An incomplete campus search still blocks deactivation and the full refresh fails if coverage cannot be verified. No database migration is required.

[v1.21.0 → v1.21.1](https://github.com/1834423612/osu-evaluation-info/compare/v1.21.0...v1.21.1)

## v1.21.0 — Isolated development database and mobile testing

Run `pnpm dev` to create an isolated PostgreSQL 18 database with sample courses, syllabi, ratings, student plans, calendars and accounts. Select a sample user in **DEV · Local** on your computer or phone over a trusted LAN or Tailscale connection.

**View live** compares allowlisted public data on a separate port. Account cookies and writes stay local. Use `pnpm dev:db:reset` after stopping the server to start fresh. Development no longer falls back to a deployed database. No production migration is required.

[v1.20.0 → v1.21.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.20.0...v1.21.0)

## v1.20.0 — SSLE schedule and participating classes

Browse verified survey windows and participating classes at `/ssle`. Search the class roster, expand a row for instructors and deadlines, and export the official schedule to a calendar. Course cards show open surveys for matched classes and the scheduled report date.

When Full Term opens before 7-week Session 2, the banner groups the active survey link with its deadline and labels the next session’s opening countdown separately. Developer tools can preview phases or an Eastern date across pages.

The official report date is a schedule. Site ratings show as updated only after a confirmed publication. This version reuses the v1.19.0 calendar and roster archive and requires no additional database migration.

[v1.19.0 → v1.20.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.19.0...v1.20.0)

## v1.19.0 — SSLE dates and class roster archive

The calendar includes published survey opening times, deadlines and instructor report dates. Official course evaluation panels show term-specific notices and link to the participating class list. Mobile descriptions, translations and controls match the course-tag type size. Desktop translation controls are larger.

A daily roster archive preserves publicly listed instructors, class numbers, activation dates and comments across campuses and Columbus departments. The first `node scripts/calendar/sync-ssle-roster.mjs --apply` initializes the archive in the planning namespace. See the [scheduled collection guide](catalog/scheduled-sync.md).

[v1.18.1 → v1.19.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.18.1...v1.19.0)

## v1.18.1 — Full source refreshes and per-item timeouts

Daily syllabus refreshes visit every published term and document. Weekly RMP refreshes rediscover all six campuses and check each professor’s review pages. Independent items continue after an individual document or profile fails, with incomplete items available for retry.

Catalog publication requires complete partition coverage. The academic calendar requires both official sources before replacement. This patch uses the existing database schemas.

[v1.18.0 → v1.18.1](https://github.com/1834423612/osu-evaluation-info/compare/v1.18.0...v1.18.1)

## v1.18.0 — Course detail workspace and instructor evaluations

Course details bring sections, teaching evaluations and syllabi into one drawer. Section filters keep other classes visible. Meetings retain their dates and rooms, and each instructor has separate scores and identity details.

Official course summaries and individual instructor trends have separate views. RMP distinguishes reviews of this course from an instructor’s other courses. Instructor detail links support browser navigation.

Weekly syllabus ranges stay together in the original and translated views. Mobile course descriptions, favorite folders and translation controls fit the drawer. Upgrade requires no database migration.

[v1.17.0 → v1.18.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.17.0...v1.18.0)

## v1.17.0 — RMP review filters and credential management

The binding grid filters by effective course state, decision origin and campus. Ambiguous records identify competing courses and teaching evidence in the inspector and the AI reader. Historical course lookup explains competing guide results.

Issuers can retrieve active independent AI credentials and explicitly replace older hash-only tokens. Expired credential deletion erases the token material and retains binding history. Run `pnpm rmp:admin:migrate --production` before deployment. Keep `USER_DATA_SECRET` or its `BETTER_AUTH_SECRET` fallback consistent across instances.

[v1.16.1 → v1.17.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.16.1...v1.17.0)

## v1.16.1 — Readable archive downloads

The admin grid cycles each column through ascending, descending and default review priority. Pinned archive URLs support long-lived CDN caching and verified downloads.

The JSONL download now streams decoded records for clients that accept HTTP compression. The explicit gzip download remains available for offline storage. Both representations were read back through Next.js and verified against the same dataset SHA-256. This release uses the existing catalog edition.

Three isolated PostgreSQL 18 runs compared the 14,128-row guide with an indexed relational model. The immutable archive retains a compressed publication and the application reuses its search index. [Storage benchmark](catalog/course-conversion-storage-benchmark.md)

[v1.16.0 → v1.16.1](https://github.com/1834423612/osu-evaluation-info/compare/v1.16.0...v1.16.1)

## v1.16.0 — RMP binding workspace and scoped AI access

Administrators can edit across pages, paste a column and save up to 100 changed rows together. Independent AI credentials can cover selected course bindings or the full binding dataset, with separate read and publish permissions. Published bindings carry evidence, version checks and an audit record.

Campus inventory, review dates and official course records distinguish quarter-era Biology labels and former Fisher course codes. The December 6, 2026 review confirmed course associations for 215 reviews across 28 label groups.

Run `pnpm rmp:admin:migrate --production` at deployment to install the AI access table. Existing proposal tokens continue to use human review.

Archive the Registrar’s source PDF, JSONL and manifest once in the catalog database using the documented import command. The quarter-to-semester guide is available as a public dataset with a searchable API, offline CLI, physical page references and original conversion conditions. Administrators and external AI clients use the same historical evidence. [Dataset and usage](catalog/quarter-semester.md)

[v1.15.1 → v1.16.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.15.1...v1.16.0)

## v1.15.1 — RMP review pagination recovery

When reviews change between collection pages and the distinct count or source total no longer matches, the collector rereads that professor from the first page. The new checkpoint survives request-budget pauses. If the reread is still inconsistent, the job reports the error and retains a retryable checkpoint.

The collector applies its v3 migration on first use. Two additive columns identify the scan that saw each review. Existing checkpoints start at scan zero.

[v1.15.0 → v1.15.1](https://github.com/1834423612/osu-evaluation-info/compare/v1.15.0...v1.15.1)

## v1.15.0 — Course reviews, instructor profiles and directory sources

Course details show reviews for the selected course and campus. Current instructors have separate all-course ratings, previews from other courses and full profiles. Personnel popovers include verified department appointments, archived directories and dated teaching records with provenance.

Run `pnpm db:people:init` to install the additive people-evidence table. Reviewed observations can be replayed with their file fingerprint. Existing RMP source reviews, collector tables and directory cache are preserved.

[v1.14.2 → v1.15.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.14.2...v1.15.0)

## v1.14.2 — RMP faculty and course reconciliation

RMP reconciliation restores missing decimal points in course labels when official campus records establish the exact course. Official instructor evidence and documented faculty profiles resolve additional identity links. The weekly job runs the same matcher after saving source data.

Upgrade requires no database migration.

[v1.14.1 → v1.14.2](https://github.com/1834423612/osu-evaluation-info/compare/v1.14.1...v1.14.2)

## v1.14.1 — Saved syllabus sync

Rechecking an unchanged syllabus keeps the device’s check time and leaves the cloud revision unchanged. Existing conflicts caused solely by different check times clear automatically after the account workspace compares the saved content. Concurrent changes to the course, class, syllabus revision or read status still appear for review.

Upgrade requires no database migration.

[v1.14.0 → v1.14.1](https://github.com/1834423612/osu-evaluation-info/compare/v1.14.0...v1.14.1)

## v1.14.0 — Course and instructor search

- Enter an instructor’s name in course search to find matching sections and campus-specific RMP faculty profiles. The catalog identifies instructors on their sections. The RMP links open separately labelled profiles. Shortcuts below the search box open the instructor, course title and prerequisite fields.
- Reopening the calendar restores the last calendar selected on this device. Subscription refreshes keep the active calendar and source order.
- Sync review highlights conflicts in red and compares the affected fields. For saved syllabi, a timestamp-only difference identifies the matching course, class and versions.
- A syllabus update appears as a round indicator in the personal menu. The official syllabus lookup now sends the same term filter as the university library and validates the term on every returned entry.

Upgrade requires no database migration or saved-data conversion.

[v1.13.0 → v1.14.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.13.0...v1.14.0)

## v1.13.0 — Degree requirement trees and semester planning

Explore imported degree requirements as a tree. Compare report status with courses on the plan, see transfer credit, and assign a course to a requirement. An existing planned course keeps its semester. Fixed catalog credits count toward the requirement.

Each semester starts with its campus selector and keeps actions within reach while scrolling. Course search in the planner and explorer includes decimal variants such as `1234.01`.

Find official calendar controls above the calendar sources. From a shared calendar, copy its ICS URL and paste it into Google Calendar’s **From URL** settings. Existing feed links continue to work.

Syllabus history shows versions with distinct readable text and lets readers retry a failed lookup. Translation controls show the selected provider’s icon.

No database migration or saved-plan conversion is required.

[v1.12.0 → v1.13.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.12.0...v1.13.0)

## v1.12.0 — Clearer official calendar dates and stable subscriptions

Choose **Concise** or **OSU original** for official calendar dates. Concise titles are available in English and Chinese, with the applicable session, fee, refund or closure condition shown alongside the date. Open an entry to read the Registrar’s wording. Spring break follows the Registrar’s listed days, and an office closure alone does not cancel classes.

Share an official calendar directly or include it in a combined calendar. After the owner syncs their display preference, existing share pages and ICS subscriptions use it on their next refresh. Links, event identifiers and event colors stay stable when the wording changes.

**Upgrade.** The existing four-hour calendar job supplements Registrar records with unambiguous matches from OSU’s mobile academic calendar. Unchanged rows are skipped. No database migration or resubscription is required. [Calendar guide](planning/calendars.md)

[v1.11.1 → v1.12.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.11.1...v1.12.0)

## v1.11.1 — Faster catalog coverage validation

The catalog sync now checks section coverage for each candidate term against its latest accepted run using the existing run/term index. This fixes a PostgreSQL statement timeout during preflight and applies the same check inside the publication trigger. Term, campus and subject rejection thresholds are unchanged, including when a baseline contains archived sections.

**Upgrade.** From catalog schema 13, 14 or 15, run `pnpm catalog:migrate` before the next sync. Migration 16 updates the coverage function and its read view, preserving existing reader grants and distinguishing empty legacy classification values from totals. The upgrade requires no new index, extension, snapshot rewrite or search-index rebuild.

[v1.11.0 → v1.11.1](https://github.com/1834423612/osu-evaluation-info/compare/v1.11.0...v1.11.1)

## v1.11.0 — Course search, calendar dates and semester planning

- Advanced course search suggests prerequisites, instructors, titles, subjects and course numbers within the selected term and campus. Instructor prefixes such as `Ja* Sm*` can match a name without spelling it in full.
- Recent searches and history restore the term, campus and applied filters. Changing a filter uses the keyword currently in the search box. Campus menus show bilingual names in Chinese, and the filter panel keeps its size when switching categories.
- Calendar events follow their actual Eastern dates, including all-day spans and events ending at midnight. Mobile timetables show more course details. Semester planning gives unscheduled courses, alternatives and pending requirements distinct controls.
- Saved-item sync shows local and cloud values for each changed field. Course translations handle escaped line breaks and can expand clipped text. The translation label identifies the provider that returned the result.

**Upgrade.** No database migration, search-index rebuild or saved-data conversion is required when upgrading from `v1.10.0`. Search suggestions read the published catalog for the selected scope. This release does not refresh official OSU or RMP source data.

[v1.10.0 → v1.11.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.10.0...v1.11.0)

## v1.10.0 — Course workspaces and restorable catalog history

Course search cards show official evaluations and RMP feedback separately, instructor portraits, and meeting times for individual sections. Saved items, planning, calendar previews and sharing use compact controls. Device sync shows which fields differ and lets you resolve them in the affected workspace.

Catalog maintenance keeps the three most recent accepted generations **per term** in hot storage. Older observations retain their source JSON, identity and observation time through shared payloads and archive blocks. Published search generations are prepared by maintenance and can be reused across unchanged snapshots. Public search requests read a prepared index.

**Upgrade.** Back up the catalog and dependent view definitions and rehearse a restore. Pause the previous scheduled writer before applying the catalog migrations with `pnpm catalog:migrate`. Resume maintenance after the schema and a read from each dependent view have been verified. Existing snapshots are compacted in resumable batches. The update requires no additional PostgreSQL extension. Saved-data exports and public HTTP formats remain compatible. [Catalog operations](catalog/operations.md) · [Search operations](search-operations.md)

[v1.9.0 → v1.10.0](https://github.com/1834423612/osu-evaluation-info/compare/v1.9.0...v1.10.0)

## v1.9.0 — Consistent interfaces, translation and search

This compatible feature milestone preserves existing saved-data/import-export formats and existing HTTP contracts. On November 29, 2026, the production deployment of commit `34aac990a7222add8467bfaf8ef93335e9b5a242` reached READY and the custom domain reported that same commit.

- A shared visual system with system fonts, Scarlet accents, consistent heading/control sizes and responsive workspaces. Tailwind utilities live directly on elements; shared headers, buttons and Iconify keep common controls consistent.
- Visual exact-field query editing and removable conditions, local saved-item search, and a set-based RMP faculty-library query with separately guarded index installation.
- Administrator access follows the valid site session, verified account and live database role. Device sessions remain visible throughout the session; passkey errors are independent. Sync review compares changed fields in bounded panels while preserving existing atomic item/collection writes.
- Bilibili Index-Translate-35B-A3B and 9B join translation routing ahead of the configured NAS and browser Google. Preferred Bilibili choices permit failover and display the actual returned source. Each provider keeps independent admission and cooldowns.
- A versioned university glossary in the translation domain, with validated local JSON operations, optimistic revision updates, public read-only snapshots and version-aware translation caches.
- Scoped, expiring, revocable AI job tokens can read complete paginated public profile/review/published-course sources. Copied research instructions require original-source checks; only explicit human approval can persist mappings.

### Operator prerequisites

Back up affected domains, including the whole `osu_translation` schema and its new glossary, and keep restorable RMP/identity backups. Run `pnpm db:translation:init` before the new adapters serve traffic; it upgrades old CHECK constraints and installs the glossary. Existing administrator grants remain database-managed; no new account receives automatic authority. Debug and maintenance authorization remain separate.

Deploy and verify the new set-based RMP query **before** running:

```sh
node --env-file-if-exists=.env.local scripts/search/migrate.mjs --after-query-release
```

For the November 29 rollout, the guarded migration ran only after the new query deployment was verified. The four supporting indexes and two newly created review GIN indexes were all valid, and the read-only audit passed. Empty/name/course HTTP searches were rechecked after migration: all returned 200, positive profile results and unchanged recorded totals of 9436/57/52. See [search operations](search-operations.md) for the dated SQL samples and migration effects. Before rolling back to the earlier correlated query, review plans and the review GIN index state: that query can choose a much slower plan with those indexes.

See [translation operations](translation-operations.md), [administrator roles](admin-roles.md), [AI assistance](rmp/assistance.md) and [testing](testing.md) for setup and verification. Translation initialization for this rollout is complete following a full-schema backup and archive-decode verification. Other installations still require the documented migration.

### Verification

Local release checks and the November 29 production checks are recorded separately. The production facts below apply to the verified commit above.

| Check | Recorded result |
| --- | --- |
| JavaScript suite | 843 total: 810 passed, 33 conditional skips, 0 failures |
| Python suite | 110 total: 108 passed, 2 skips |
| Lint, types and production build | Passed |
| Database and live translation | RMP database 19, translation database 2 and real Bilibili synthetic requests 2 passed |
| Navigation and rendering | 72 visual captures and 150 navigation visits, including exact breakpoint checks, passed |
| Course interactions | 28 English/Chinese filter, detail and syllabus cases, including native drawer dragging, passed |
| RMP administration | Latest administrator 8 plus access-gate checks, batch 10 and assistance 6 passed |
| Other browser coverage | Onboarding 5, syllabus, planning/search and workspace checks passed |
| Calendar and sharing | All nine viewports (1440/768/390/389/384/380/376/375/320 px), sharing and the saved preview at 320 px passed |
| Production pages and search | Eight pages and the Tailwind bundle passed; empty/name/course RMP searches passed before and after migration; PSYCH 1100 returned one course for each of `mns` and `col` |
| Production terminology and translation | Public glossary returned 27 terms with `no-store`; a real 9B synthetic request translated `extra credit` as `额外加分` |
| Unauthenticated access | Devices/calendar/planning returned 401; RMP administration, administrator users and AI access returned 403 |
| Production index audit | All six indexes valid; read-only audit passed. One SQL sample per query: empty 120.568 ms, name 99.256 ms, course 128.409 ms |

The default JavaScript/Python commands skipped 35 cases in total (33/2); those skips were unexecuted in those runs and are not passes. Separately executed database/live opt-ins are listed above. SQL timings are individual observed samples, not latency guarantees.

## v1.8.0 — Workspace clarity and RMP administration

The November 26 production rollout installed administrator roles and the RMP decision/assistance schemas after verified backups, then applied the reviewed course-only plan. It preserved raw profiles/reviews, identity mappings and manual decisions. Other installations must run the documented migrations; publishing a tag does not migrate a database.

- Rendered syllabus comparisons and explicit source/format change categories, with safe folding of duplicate archived copies.
- Shared search inputs and catalog pipeline, exact prerequisite/title/instructor filters, complete decimal-course families and return-to-search breadcrumbs.
- Live section/seat progress, prominent full-course indicators and event details sized to the actual available rectangle.
- Official no-class day stripes, shared native scroll chaining, registered swipe tabs and more visible official/RMP evaluation choices.
- Conservative verified-subject numeric RMP reconciliation, durable manual overlays/audit, compact responsive review tools and database-backed account administrator roles.
- Operator prerequisites: install administrator/identity schemas, review both course-plan fingerprints before applying, and explicitly grant the first existing account through the controlled role CLI. No account receives automatic production authority.
- Batch course binding with editable reason templates, scoped local/remote AI review jobs, immutable pending suggestions and explicit human subset approval.
- Preserve canonical course searches for profiles without active reviews and restrict administrator course suggestions to the selected campus.


## v1.7.1 — Catalog synchronization diagnostics

### Fixes and improvements

- Retain a section's verified subject and course number when official parent metadata disagrees. Explicit checks and original-parent provenance prevent uncertain identities from being accepted silently.
- Pinpoint sync errors by operation, request, page, JSON field, expected/actual values, record IDs and validator file/line. Actions summaries retain verified differences and redact connection credentials.
- Compare an official subject with accepted archives using a read-only inspection command, including changes of campus.
- Align package metadata with `1.7.1` and document release history in both languages.

### Operator notes

Catalog fixes were committed November 25; release history and package metadata were aligned November 26. No schema migration is introduced. See [sync diagnostics](catalog/scheduled-sync.md#diagnose-a-failed-run). Re-running an older Actions run uses its original commit; see [GitHub rerun behavior](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs).

## v1.7.0 — Independent plans and timetable controls

### New features

- Keep multiple independent planning workspaces and share selected semester plans through scoped links.
- Compare flexible timetable alternatives in complete week views, with personal enrollment labels alongside official records.
- Read clearer calendar timetables and configure multiple device reminders.

### Improvements and fixes

- Refresh official seats during simulation, restore automatic/fixed choices and retain calendar source previews on narrow screens.
- Group shared saved content by course, term and campus, with simpler copied-link feedback.

### Operator notes

Plan links require `20261123_planning_shares.sql`. Preview production migrations with `pnpm user-data:migrate --production`; review and back up the intended database before applying. See [planning operations](planning/guide.md).

## v1.6.1 — Catalog coverage and search recovery

### Fixes

- Refuse severely degraded official refreshes and keep the last accepted catalog available for search.
- Prepare redundant accepted search indexes and bound recovery from earlier accepted generations.
- Ignore null term placeholders while validating searchable identities.
- Maintain accepted indexes after sync failures and report maintenance outcomes separately.

### Operator notes

Install catalog migration 7 with `pnpm catalog:migrate`; scheduled synchronization does not migrate schemas. Recovery and quarantine need explicit investigation. See [catalog operations](catalog/operations.md#coverage-guard-and-recovery).

## v1.6.0 — Calendars, subscriptions and sharing

### New features

- Save schedule groups, combine calendars and subscribe to supported feeds with official-source context.
- Share calendars with publication/revocation controls and preview saved content selected by folder.
- Control sync per feature and review planning conflicts explicitly.
- Compare archived syllabus revisions with line-level content differences.

### Improvements and fixes

- Preserve drafts, isolate stale dialog results and keep subscribed events read-only.
- Retain assignment categories in feed imports/exports, use Eastern date boundaries and improve mobile event controls.

### Operator notes

Calendar and development-account records require this tag's user-data migrations. Preview with `pnpm user-data:migrate`, then follow [calendar operations](planning/calendars.md) for the intended environment.

## v1.5.0 — Curriculum planning

### New features

- Build private semester plans from locally processed PDF candidates, with reviewed extraction and source context.
- Browse archived official curricula, requirement branches, alternatives and inspected semester examples.
- Move courses between terms, inspect catalog details and compare workload-limited course combinations.
- Simulate section timetables with conflict checks, restore portable backups and synchronize account-backed plans.

### Improvements and fixes

- Preserve repeated requirements, unsuccessful attempts and alternative pathways; improve mobile dialogs and timetable controls.
- Require the patched Next.js dependency version shipped with this milestone.

### Operator notes

Apply [planning migrations](planning/guide.md) before enabling account storage and publish reviewed templates before serving them. Imported candidates and recommendations require review; they are not official degree audits or a guarantee of complete source coverage.

## v1.4.0 — Accounts, collections and device sync

### New features

- Sign in with email codes, passkeys or an optional password, with single-use recovery codes.
- Organize favorites into collections/tags, selectively import/export items and restore private backups.
- Synchronize devices with queued operations and explicit conflicts; transfer selected content using approved pairing and revocable links.
- Search/export local activity and translate full syllabi with bilingual Chinese PDF export.

### Improvements and fixes

- Preserve content through concurrent edits, capacity limits and partial account outages; protect unfinished forms.
- Add opt-in diagnostic reports and administrator statistics with separate storage/retention controls.

### Operator notes

Self-hosting needs the account/user-data schemas and authentication/email configuration in [account operations](user-data.md). Back up data and review migrations before applying them. Source archives and private user data have separate retention rules.

## v1.3.0 — Search, faculty library and permanent archives

### New features

- Search catalogs with intent recognition and typo tolerance, with exact course-code requests routed to OSU.
- Browse faculty source profiles and course-labeled reviews with verified/unconfirmed identity distinctions.
- Permanently retain catalog/syllabus history, preserve term archive heads and recover removed-course details.
- View a filtered course-update feed derived from complete snapshots.

### Improvements and fixes

- Reconcile course labels across campuses while retaining distinct source profiles; improve panel scrolling and navigation.

### Operator notes

Apply this tag's catalog, syllabus and RMP library migrations. Permanent archives increase storage use and need independent backups. Source labels alone do not confirm instructor identity. See [catalog lifecycle](catalog/lifecycle.md) and [RMP library](rmp/library.md).

## v1.2.0 — Syllabi and reference guides

### New features

- Read published official syllabi with outlines, zoom, section selection and browser-local Letter PDF export.
- Bookmark versions and retain update alerts until changes are explicitly reviewed.
- View staff roles and separate RMP, SEI and SSLE ratings while filtering available/unpublished documents.
- Open bilingual methodology articles and OSU reference guides in contextual panels.

### Improvements and fixes

- Improve scrolling, PDF typography/images/margins, browser-local source times and preservation of manual translations.

### Operator notes

Initialize archives with `pnpm syllabus:migrate` before scheduled archival. Official access restrictions still apply; PDF fidelity depends on the source document.
