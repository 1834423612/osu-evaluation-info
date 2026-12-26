# Moving courses, comparing schedules and exporting

[简体中文](../zh-CN/planning/workspace.md) · [Planner](guide.md) · [Multi-term search](degree-search.md)

## Bring a schedule into a different plan

The browser remembers the selected plan for each account. Explicit plan and term links take priority. The main plan opens if the selection is absent or has been deleted.

With at least two plans, start a transfer from the current plan, year or semester. Pick the destination and review the preview. The source remains intact. The main plan can be either the source or the destination.

- **Entire plan** replaces the destination contents, including BDP records and the saved timetable. The destination identity, other plans and personal calendars remain. Download a backup and confirm the replacement. Unsaved experiments and cached previews stay behind.
- **Schedule only** merges planned courses, applicable section choices, alternative groups and simulation preferences. Existing records, BDP and grades at the destination remain. Narrow the scope to a year or term to copy just those courses into their original semesters.
- **Review skipped items** for duplicates, campus conflicts and incomplete groups. If another tab changes a plan, refresh the preview. Undo is available until the next edit.

## Compare timetables

Smart mode prefers a complete timetable with open seats and compatible meeting times. If none fits, it first minimizes the number of waitlisted sections, then the longest queue, then the total waiting. Compare schedules with fewer campus days, shorter breaks, later starts or earlier finishes at comparable availability. The planner keeps up to 24 distinct combinations. Limited searches show only the options found.

Smart suggestions exclude missing dates, stale seat data and full waitlists. Use time-only mode to diagnose conflicts. Imported registrations stay locked. Manually pinned sections still require a seat check. Queue size does not measure admission probability. Saving a schedule does not join a queue. Other sections of the same course, time conflicts and credit limits can prevent enrollment. See [OSU waitlist rules](https://registrar.osu.edu/student-hub/course-enrollment-information/waitlist/).

## Resume a preview

Switch between the schedule, checks, comparisons, campus, degree, sections and saving. Use the arrow keys, Home and End to move between tabs. Choose a load column to open its pair of semesters and focus that term. The URL fields `studyTab` and `studyPage` contain only a view and an ordinal position.

On return or reload in the same tab, the browser first refreshes the catalog and offering evidence. It can reuse a result if the board, options, campuses, evidence and version still match. Editing inputs clears stale results. Generating again forces a new search. Temporary storage excludes source reports, acknowledgments and seat checks. If storage fails the planner can recompute. Saving requires fresh validation.

## Export for yourself or an advisor

Open export from the semester board or academic preview. The file language affects the preview and download independently of the site. Choose PDF, PNG or JSON and inspect the preview before downloading.

- Opt into the full schedule to include completed courses in their original semesters, covering the known years from entry through graduation. This choice resets at each opening. Missing dates are never guessed.
- PDF text is searchable. PNG saves the selected page. Transfer and college instructions appear on separate pages. Estimated and unknown hours are marked separately.
- The semester board and full schedule use `waho.semester-plan.v1`, excluding personal grades, raw reports and section choices. The academic preview also supports the original detailed v2 and compatible v1 exports. Review the included courses before sharing.

## Design references and applications

These product patterns informed interface decisions. University rules govern enrollment.

| Product feature | Planner application |
| --- | --- |
| [IBM Carbon · Tabs](https://carbondesignsystem.com/components/tabs/usage/) | Keep one result view visible and route arrow keys between tabs. |
| [IBM Carbon · Data table](https://carbondesignsystem.com/components/data-table/usage/) | Align credits in the same column in every term. |
| [IBM Carbon · Progress indicator](https://carbondesignsystem.com/components/progress-indicator/usage/) | Keep the transfer scope visible until confirmation. |
| [IBM Carbon · Modal](https://carbondesignsystem.com/components/modal/usage/) | Review the destination and consequences before replacing a plan. |
| [IBM Carbon · Inline loading](https://carbondesignsystem.com/components/inline-loading/usage/) | Keep the form usable during background calculation. |
| [IBM Carbon · Notification](https://carbondesignsystem.com/components/notification/usage/) | Show a failed save where the user can retry. |
| [IBM Carbon · Structured list](https://carbondesignsystem.com/components/structured-list/usage/) | Separate the term, course code and credit value. |
| [IBM Carbon · Tile](https://carbondesignsystem.com/components/tile/usage/) | Group a candidate schedule with its own tradeoffs. |
| [IBM Carbon · Content switcher](https://carbondesignsystem.com/components/content-switcher/usage/) | Switch file format without leaving preview. |
| [IBM Carbon · Pagination](https://carbondesignsystem.com/components/pagination/usage/) | Show two terms per page while keeping the full load chart. |
| [IBM Carbon · Dropdown](https://carbondesignsystem.com/components/dropdown/usage/) | Name each destination plan explicitly. |
| [AWS Cloudscape · Tabs](https://cloudscape.design/components/tabs/) | Keep export in the shared header across result views. |
| [AWS Cloudscape · Split panel](https://cloudscape.design/components/split-panel/) | Compare the destination and incoming changes before writing. |
| [AWS Cloudscape · Wizard](https://cloudscape.design/components/wizard/) | Choose a scope and destination before applying changes. |
| [AWS Cloudscape · Container](https://cloudscape.design/components/container/) | Group projected credits and load without a stack of nested cards. |
| [AWS Cloudscape · Flashbar](https://cloudscape.design/components/flashbar/) | Offer undo after a successful transfer. |
| [AWS Cloudscape · Table](https://cloudscape.design/components/table/) | Repeat course headers on continuation pages. |
| [AWS Cloudscape · Cards](https://cloudscape.design/components/cards/) | Make differences between proposed timetables scannable. |
| [AWS Cloudscape · Segmented control](https://cloudscape.design/components/segmented-control/) | Keep the selected export format visually distinct. |
| [AWS Cloudscape · Expandable section](https://cloudscape.design/components/expandable-section/) | Keep individual evidence out of the default schedule. |
| [Microsoft · Excel worksheets](https://support.microsoft.com/en-us/office/move-or-copy-worksheets-or-worksheet-data-47207967-bbb2-4e95-9b5c-3c174aa69328) | Keep the source intact and let the user choose a destination. |
| [Microsoft · TabView](https://learn.microsoft.com/en-us/windows/apps/design/controls/tab-view) | Keep the active view separate from the editable document. |
| [Microsoft · NavigationView](https://learn.microsoft.com/en-us/windows/apps/design/controls/navigationview) | Separate view selection from actions on the selected plan. |
| [Microsoft · Command bar](https://learn.microsoft.com/en-us/windows/apps/design/controls/command-bar) | Place transfer beside the semester or year it affects. |
| [Microsoft · Dialogs](https://learn.microsoft.com/en-us/windows/apps/design/controls/dialogs-and-flyouts/dialogs) | Require an explicit decision for replacement. |
| [Microsoft · InfoBar](https://learn.microsoft.com/en-us/windows/apps/design/controls/infobar) | Report skipped courses without interrupting the whole transfer. |
| [Microsoft · Progress controls](https://learn.microsoft.com/en-us/windows/apps/design/controls/progress-controls) | Keep background work near its status text. |
| [Google · Sheets printing](https://support.google.com/docs/answer/143346?hl=en) | Select the output range before downloading. |
| [Google · Calendar events](https://support.google.com/calendar/answer/37113?hl=en) | Distinguish the selected period from a wider group. |
| [Google · Calendar export](https://support.google.com/calendar/answer/37111?hl=en) | Use the selected plan as the file boundary. |
| [Google · Calendar import](https://support.google.com/calendar/answer/37118?hl=en) | Ask which destination receives the copied data. |
| [Google · Drive download](https://support.google.com/docs/answer/49114?hl=en) | Offer multiple formats for one document. |
| [GitHub · Project views](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/managing-your-views) | Keep the current view addressable in the URL. |
| [GitHub · Roadmap](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-roadmap-layout) | Keep the overview of the full horizon visible while moving through terms. |
| [GitHub · Project export](https://docs.github.com/en/issues/planning-and-tracking-with-projects/managing-your-project/exporting-your-projects-data) | Offer structured data alongside the printable layout. |
| [GitHub · Table layout](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-table-layout) | Choose a consistent order for repeated course fields. |
| [Notion · Database views](https://www.notion.com/help/views-filters-and-sorts) | Share one schedule between views without rerunning the solver. |
| [Notion · PDF export](https://www.notion.com/help/export-your-content) | Separate output settings from page preferences. |
| [Notion · Timeline](https://www.notion.com/help/timelines) | Use term order rather than the time a course was imported. |
| [Notion · Calendar](https://www.notion.com/help/calendars) | Provide a direct jump from the overview to an individual period. |
| [Notion · Buttons](https://www.notion.com/help/buttons) | Name the action and keep its scope close at hand. |
| [Notion · Page layouts](https://www.notion.com/help/layouts) | Move secondary requirements and transfer notes off course pages. |
