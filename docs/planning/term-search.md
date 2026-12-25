# Checking a one-semester suggestion

[简体中文](../zh-CN/planning/term-search.md) · [Planner](guide.md) · [Planning evidence](reference.md) · [Testing](../testing.md)

## Start with the draft

Select **Suggested**, a later semester, a campus and a program or manual list. Set the credit and subject limits. The draft includes existing workload. Resolve uncertain existing credits before asking the planner to fill the remaining space.

- The imported audit supplies named options. A title, an observation or an inferred category alone cannot establish membership. A prior failure remains in the record when you add a new attempt. Credit from a pass, transfer or exam does not establish a specific letter grade.
- The manual catalog needs a matching term, campus, career and fixed credit value. Ambiguous qualifications, permission and concurrent requirements need review. You can inspect additional catalog candidates in batches of 60.
- A versioned plan requires a single compatible route. A class that needs a simultaneous enrollment can appear only in a qualifying combination. Confirmed assignments and existing registrations constrain the search. An example or preferred subject only influences order.

The draft gives distinct options to open requirements and accounts for remaining count or credit floors. Workload is counted once per course in millionths of a credit. A displayed match remains a proposal until you check its applicability. No recommendation confers permission to enroll or proves degree completion.

## Compare classes before saving

**Check sections and seats** first finds timetables that fit your selected sections and blocked times in a browser worker. It refreshes seats for up to 48 distinct sections across those timetables per check, then ranks the options again. If the first group is full, it can check a second group within that limit. A collision can lead to another class or a different set of courses. A missing class, partial listing, unverified pairing, missing time, stale read, waitlist or full section keeps the check open for review. A failed check does not demonstrate that every possible schedule conflicts.

**Prefer sections with fewer documented weekly hours** is off by default. When selected, the check reads the public program scope and target term, with no personal history or list of your classes. It compares open alternatives for the same courses using reviewed hours for each exact class. The displayed comparison lists the original and preferred classes, source links, release and number of matched classes. Unknown or contradictory hours have neutral weight. Unavailable, mismatched or expired evidence leaves the ordinary ranking in place. Review conflicts separately. Workload evidence cannot change eligibility.

**Add combination to board** adds a draft. It leaves existing selections, calendars and registrations intact. The planner rechecks the public version and current plan before writing. A checked preview also requires unchanged class identities, meeting times and seat evidence from a new read. Refresh a preview older than five minutes or one affected by a change. To apply class numbers, use the separate timetable workflow.

**Load up to 24 ratings** is optional. Each click submits public course identifiers and campus for another batch. Narrow requirement pools get a turn before broad ones repeat. SEI and SSLE remain separate. Missing ratings receive the neutral prior, and ratings never supply prerequisite evidence.

## Offline verification

From the checkout on Node 24 with dependencies installed, run the following synthetic suite. It uses test doubles at network boundaries. No service or database is required.

```sh
node --test tests/planning/next-term-search.test.mjs tests/planning/next-term-sections.test.mjs tests/catalog/browser-transport.test.mjs
```

The independent enumerator tests 1,000 small count and credit cases with seed 20261223. It compares feasibility, marginal progress and scarce coverage. The section tests cover fixed times, alternative classes, stale replies, identities, release drift and failed reads. The [browser checks](../testing.md) cover the bilingual interaction and delayed ratings.

The route compiler can retain up to 120 routes. The term search keeps all subsets for up to 12 candidates, subject to the assignment and node budgets. Larger cases retain at most 128 partial states. A search expands up to 50,000 states and keeps at most 128 verified bundles. A draft admits 24 additions. A section check considers up to 24 bundles in batches of four. The search reports limits separately from conflicts. It cannot certify global optimality.

### Checking a term in a multi-year draft

In a published term, open **Check sections** to include existing classes and their locks. Only public course and class identifiers reach the catalog. The local comparison reuses equivalent reads across options. It checks at most 24 combinations in groups of four and requests at most 48 seat updates. A truncated list or an unavailable lab is a reason to check again. A time conflict rules out only that exact group on that release. A full section does not remove the course from later searches.

Choose days without campus attendance or days without synchronous meetings. Live online classes count toward the second limit. For fixed weekdays, review the intersection across weeks. Flexible schedules show the smallest weekly count. Check exams, one-off meetings and travel separately. An absent meeting time does not establish asynchronous delivery. A verified class group concerns that term only. Saving checks the catalog, meetings and fresh seats again. A failed check leaves the plan unchanged. Retry or keep a course-only draft. No action registers a class.

An explicit demanding-course limit still applies. A higher-limit preview is reversible and keeps the original settings. In next-term recommendations, course-wide averages are descriptive. Comparable OSU instructor scores can break a tie after eligibility, meeting and seat checks. They require the same instrument, class identity evidence and a valid sample period. Disabling this preference removes its weight.
