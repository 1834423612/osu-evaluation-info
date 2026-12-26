# Moving courses, comparing schedules and exporting

[简体中文](../zh-CN/planning/workspace.md) · [Planner](guide.md) · [Multi-term search](degree-search.md)

## Bring a schedule into a different plan

The browser remembers the selected plan for each account. Explicit plan and term links take priority. The main plan opens if the selection is absent or has been deleted.

Transfer from a plan, year or semester to another plan. Check the destination before continuing. The main plan works in either direction. The source is kept by default.

- **Entire plan** replaces the destination contents, including BDP records and the saved timetable. The destination identity, other plans and personal calendars remain. Download a backup and confirm the replacement. Unsaved experiments and cached previews stay behind.
- **Schedule only** merges planned courses, applicable section choices, alternative groups and simulation preferences. Existing records, BDP and grades at the destination remain. Narrow the scope to a year or term to copy just those courses into their original semesters.
- **Remove after transfer** requires confirmation. Remove only courses that actually transferred or clear the whole source, including items left behind. The main plan keeps its entry. Check duplicates, campus conflicts and incomplete groups. Refresh the preview if another tab changed either plan.

### Recover a plan

Use Undo within 12 seconds of deleting or transferring. The trash remains available from the plan menu after closing the drawer. Restoring as a copy protects later edits.

The trash is local to the browser and account. It holds up to seven days, eight entries or 1.2 million characters, whichever limit applies first. Clearing site data removes it. If storage is unavailable, recovery lasts only on this page. Download a backup for long-term or cross-device use.

## Compare timetables

Smart mode prefers a complete timetable with open seats and compatible meeting times. If none fits, it first minimizes the number of waitlisted sections, then the longest queue, then the total waiting. Compare schedules with fewer campus days, shorter breaks, later starts or earlier finishes at comparable availability. The planner keeps up to 24 distinct combinations. Limited searches show only the options found.

Smart suggestions exclude missing dates, stale seat data and full waitlists. Use time-only mode to diagnose conflicts. Imported registrations stay locked. Manually pinned sections still require a seat check. Queue size does not measure admission probability. Saving a schedule does not join a queue. Other sections of the same course, time conflicts and credit limits can prevent enrollment. See [OSU waitlist rules](https://registrar.osu.edu/student-hub/course-enrollment-information/waitlist/).

## Resume a preview

The program directory starts unfiltered and highlights school records and programs already in the plan. Each plan remembers its chosen program and settings. The plus button after the suggested subjects opens the full list. After a preview, the route stays visible. Choose Edit settings to reopen the form and Collapse to hide the fields while keeping their values.

Swipe the sticky toolbar or use its side button to switch between plan and schedule tools. The six views stay on one row. On small screens swipe the row or use arrows, Home and End to reveal the selected view. On a phone, tap the dates in the pinned bar to jump to any semester, even from the last course. Use either set of arrows to page through pairs of terms. The menu shows the selected semester, campus and load. The load shortcut shows the visible dates, such as SP27–AU27. Tap a load column to focus that term. Swipe across a plan name to switch tools or tap to open the menu. The URL fields `studyTab` and `studyPage` store a view and ordinal position. Open Save schedule at the bottom to review changes and see submission progress.

On return or reload in the same tab, the browser first refreshes the catalog and offering evidence. It can reuse a result if the board, options, campuses, evidence and version still match. Editing inputs clears stale results. Previewing the same inputs again reuses the schedule. A change in the application window or seasonal cutoff refreshes it. Signing out clears the account results. Temporary storage excludes source reports, acknowledgments and seat checks. If storage fails the planner can recompute. Saving requires fresh validation.

## Export for yourself or an advisor

Export saved schedule uses courses in your plan. Export recommendations uses the current preview. Each opens in PDF. Switch to PNG or JSON, choose the file language and review before downloading. Files show `osu-course.kjch.net` and use local timestamps such as `_20261223102033.pdf`.

Missing names are matched in the browser against public lists for a campus and term. Future courses may show a title from an earlier matching season with the term marked. Unresolved names or campuses remain unknown. Importable backups and calendar files put the domain and timestamp in the file name to preserve their data format.

- Opt into the full schedule to include completed courses in their original semesters, covering the known years from entry through graduation. This choice resets at each opening. Missing dates are never guessed.
- PDF text is searchable. PNG saves the selected page. Transfer and college instructions appear on separate pages. Estimated and unknown hours are marked separately.
- The semester board and full schedule use `waho.semester-plan.v1`, excluding personal grades, raw reports and section choices. The academic preview also supports the original detailed v2 and compatible v1 exports. Review the included courses before sharing.

## Design references and applications

These product patterns informed interface decisions. University rules govern enrollment.

### Interaction references

| Task | Product and pattern | Application |
| --- | --- | --- |
| Pull and scroll | [Apple Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) · [WWDC · UIKit](https://developer.apple.com/videos/play/wwdc2021/10063/) · [Android Bottom sheets](https://developer.android.com/develop/ui/compose/components/bottom-sheets) · [Android Drag](https://developer.android.com/develop/ui/compose/touch-input/pointer-input/drag-swipe-fling) · [Apple Scroll views](https://developer.apple.com/design/human-interface-guidelines/scroll-views) | Expand a compact sheet first. On the way back, scroll to the top before shrinking or dismissing it. |
| Sticky controls | [Apple Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) · [Android Pager](https://developer.android.com/develop/ui/compose/layouts/pager) · [Android App bars](https://developer.android.com/develop/ui/compose/components/app-bars) · [Apple Motion](https://developer.apple.com/design/human-interface-guidelines/motion) · [AWS Pagination](https://cloudscape.design/components/pagination/) | Keep one toolbar pinned, track a slow swipe, and offer a button and reduced motion. |
| Views | [Apple Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) · [Android Tabs](https://developer.android.com/develop/ui/compose/components/tabs) · [IBM Tabs](https://carbondesignsystem.com/components/tabs/usage/) · [AWS Tabs](https://cloudscape.design/components/tabs/) · [Windows TabView](https://learn.microsoft.com/en-us/windows/apps/design/controls/tab-view) | Use tabs for peer views. Put the save action in a separate footer. |
| Settings | [Android Search](https://developer.android.com/develop/ui/compose/components/search-bar) · [IBM Search](https://carbondesignsystem.com/components/search/usage/) · [IBM Accordion](https://carbondesignsystem.com/components/accordion/usage/) · [AWS Expandable section](https://cloudscape.design/components/expandable-section/) · [AWS Cards](https://cloudscape.design/components/cards/) · [Windows Expander](https://learn.microsoft.com/en-us/windows/apps/design/controls/expander) | Pin recorded programs, leave search open and fold the settings once a schedule is ready. |
| Save | [Apple Progress](https://developer.apple.com/design/human-interface-guidelines/progress-indicators) · [Android Progress](https://developer.android.com/develop/ui/compose/components/progress) · [IBM Inline loading](https://carbondesignsystem.com/components/inline-loading/usage/) · [Windows Progress](https://learn.microsoft.com/en-us/windows/apps/design/controls/progress-controls) | Show the pending operation at the action and prevent a duplicate submission. |
| Recovery | [Apple Undo](https://developer.apple.com/design/human-interface-guidelines/undo-and-redo) · [Android Snackbar](https://developer.android.com/develop/ui/compose/components/snackbar) · [IBM Notification](https://carbondesignsystem.com/components/notification/usage/) · [Drive Trash](https://support.google.com/drive/answer/2375102?hl=en) · [Notion Restore](https://www.notion.com/help/duplicate-delete-and-restore-content) · [GitHub Restore](https://docs.github.com/en/repositories/creating-and-managing-repositories/restoring-a-deleted-repository) | Pair brief undo with longer recovery. Protect subsequent edits on restore. |
| Export | [IBM Buttons](https://carbondesignsystem.com/components/button/usage/) · [AWS Segmented control](https://cloudscape.design/components/segmented-control/) · [Google Docs Download](https://support.google.com/docs/answer/49114?hl=en) · [Google Docs Print](https://support.google.com/docs/answer/143346?hl=en) | Name the source on each button. Preview the exact format and page before saving. |

### Schedule and comparison references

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
