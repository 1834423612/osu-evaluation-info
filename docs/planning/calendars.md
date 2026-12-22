# Calendars and saved schedule groups

English · [简体中文](../zh-CN/planning/calendars.md)

## Your weekly class schedule

Open **Study → Class schedule** at `/timetable`. Select the plan, semester and week. The main plan defaults to registered courses. Independent drafts include planned courses by default. Live links and subscriptions use only registered courses from the main plan. The timetable never signs in to Buckeye Link.

Check the credit source in the course table. Variable credits show a range. Unknown amounts stay out of the total. A newly copied list can supply a planning estimate when the roster is incomplete. Estimates do not count as earned credit or toward GPA. Older copies may lack these values.

Select a section by class number, instructor or time. The same selection appears in the chosen plan and starts fixed in a simulation. Confirm any replacement before applying it to that plan. Imported sections stay fixed. Selecting a section does not register you. Online meetings with a time appear on the grid. Asynchronous or unresolved courses appear separately. Times are Eastern. Published no-class days remove the affected meetings.

The export opens on the semester view. Choose the current week if needed. Select **Include rooms & section details** to include available rooms, sections and class numbers. **Busy times only** hides course details. Zoom in on a phone to check the preview. The term view uses teaching weeks for exceptions, without a month grid. Download the PNG or landscape US Letter PDF. A mobile browser may also offer image saving on long press. A link with busy times only is a fixed copy of that week. Anyone with it can read the intervals, and copies cannot be revoked. For a live link, sync your plan and use the verified-account sharing controls. Choose whether to include locations. Review or revoke access from the same page. Recipients can retain what they have downloaded.

For Google Calendar and Outlook, copy the subscription URL into the linked calendar service. On iPhone open the subscription link. Each request rebuilds the term from the synced plan and current calendar data. The feed suggests hourly refreshes. The calendar app decides when to fetch changes. Classes without a meeting time do not create invented time blocks. Personal events, grades and other terms remain private.

## Use

Four official sources appear automatically: **Terms & exams**, **Holidays & breaks**, **Registration deadlines**, and **SSLE surveys**. They read the shared academic-calendar database, rather than copying events into each account. Open a source for a month, week or agenda view; select a date for its complete title and Registrar link. The source bar shows the most recent change to a stored date, and offers retry when dates cannot load. These sources are read-only and can be referenced by a combined calendar.

The SSLE calendar lists survey opening and closing times by session and the scheduled release of instructor reports. Events link to the Registrar’s date announcement. Published times support subscription reminders, and date-only reports appear as all-day events. Official course evaluation panels show notices for the selected term during the relevant window.

**New calendar** starts with a choice between a personal calendar, a live subscription and a combined calendar. The settings form previews the name, icon and color before saving. An empty new calendar does not count as an unfinished edit until its settings change.

Save a semester simulation as a separate group, or replace a selected saved group. Course changes mark the original group stale; they do not silently replace its sections. Open **My calendars** to rename it, edit individual events, choose its icon/color, view a week or agenda, and export ICS. Each calendar keeps its miniature preview when another source is selected. Official cards carry a shield and an Official badge, and are read-only. Private cards offer edit, delete and share shortcuts on hover or keyboard focus; touch screens keep these actions visible. A share icon identifies calendars with an active link. The mobile grid keeps all seven weekday headings on one row. Times use America/New_York, including daylight saving.

On desktop the source list and calendar scroll independently. A selected source keeps its color and carries a check or selection marker. Narrow screens stack the regions. Course and event colors remain stable. Expand a dense cluster to read full titles and open any event without aiming at a narrow tile.

Import ICS files locally, subscribe to an HTTPS/webcal ICS URL after sign-in, or combine existing calendars. A combined calendar refers to its sources; source changes appear in the combined view. Subscribed events are read-only; create an editable copy before changing them. Imports are limited to 2 MB and 3,000 expanded events; unsupported or excessive recurrence fails explicitly. A workspace supports 40 calendars. Browser storage limits may be lower; export a backup if saving reports a storage error.

Remote sources refresh after one hour when the workspace is open. A shared feed request can also refresh up to two stale sources, protected by a database lease and owner rate budget. Refresh failure keeps the last successful events. Remote fetches allow public HTTPS destinations only, revalidate redirects, pin DNS results, and bound duration and response size. Private feeds requiring cookies or an interactive login are unsupported.

## Reminders and timetable alternatives

Set up to five reminder times in calendar settings. Editable events can use those defaults, override them with their own times, or turn reminders off. An explicit event setting takes precedence. A combined calendar's explicit defaults propagate through nested sources; when it has no defaults, source-calendar defaults apply. An empty reminder list disables the inherited defaults without changing the source events.

ICS exports and shared device subscriptions include supported relative-to-start `VALARM` entries with `ACTION:DISPLAY`. Imports retain supported display alarms; unsupported alarm actions or absolute/end-relative triggers are not converted into executable actions. Multiple reminders can therefore travel with the calendar, but the receiving calendar app, its subscription behavior and notification permissions determine delivery. All-day reminders are relative to midnight at the start of the date. Reimporting an exported ICS is a snapshot; a subscribed device controls when it refreshes changed reminders.

Semester simulation starts with automatic section choices, including courses that already have an imported section. Fix a particular component only when desired, or return it to automatic selection. The weekly preview scales to the available space and uses distinct course colors. Compare the generated alternatives with **Previous timetable** / **Next timetable**, or use the left/right arrow keys while the simulation dialog is open. No initial navigation-button click is required. In My calendars, those keys compare saved simulation groups in week view; other calendar views navigate the displayed date range. Inputs, selectors and open menus retain their normal keyboard behavior. Saving uses the alternative currently displayed.

Every simulation run rereads official seat and waitlist availability for the semester’s courses, including fixed sections and asynchronous courses. Restricted sections show whether a waitlist has space, is full, is unavailable or could not be confirmed. Failed reads clear the previous run’s availability and display an unknown state; course times remain usable for comparison. Requests remain bounded and cancellable, and the button identifies the current refresh stage. Seat counts are session data and are not written into static catalog snapshots.

## Sharing and subscriptions

Choose one or more calendars and visible event categories. All categories are initially selected. Public nickname is optional. Links can last one day, one week, 30 days, or until revoked. Publishing requires a verified account and institutional-email verification, which does not prove enrollment. The same calendar selection reuses its existing subscription link; changing events updates that link. Revoking a link invalidates it; publishing again creates a new capability. Owners can keep up to 50 active links, each containing at most 30 calendars.

Recipients can view the week grid and copy selected calendars to their own workspace. A copied calendar is independent of subsequent source changes. Capability links grant access to anyone who possesses them. Event titles, descriptions, locations and ordinary event URLs in selected categories are shared; private subscription source URLs and private account identifiers are excluded. Recipient copies cannot be recalled.

Publishers and recipients can use **Copy subscription URL** to copy the ICS feed. On a computer, **Google Calendar** copies the feed and opens **From URL**. Paste the address there and select **Add calendar**. If clipboard access is blocked, select and copy the visible subscription URL. Existing subscriptions keep working. An exported ICS file is a snapshot. [Google Calendar instructions](https://support.google.com/calendar/answer/37100?hl=en) · [Outlook instructions](https://support.microsoft.com/en-us/outlook/import-or-subscribe-to-a-calendar-in-outlook-com-or-outlook-on-the-web).

## Official dates and operations

In **My calendars**, use the official date controls at the top of the workspace. **Concise** separates the event from its semester, session or conditions. Refund deadlines retain the percentage, and exam periods retain exceptions for session courses. Open an event for the exact Registrar wording. **OSU original** displays the published English title. You can choose the summary language separately.

After calendar sync, existing share pages and ICS subscriptions use the owner's saved view and summary language. Subscribers see changes on their calendar app's next refresh. Event identifiers and links stay stable. A downloaded ICS file keeps the presentation used at export.

The Registrar supplies event IDs, dates, titles and categories. A scheduled job requests published dates from the previous year through five years ahead and consolidates daily occurrences of the same event. OSU's mobile feed covers a shorter window. Its titles and notes supplement unambiguous matches on date and original title. A date outside this window still appears from the Registrar record. Office closures alone do not cancel scheduled classes. Check the course for individual exam appointments. [Registrar calendar](https://registrar.osu.edu/academic-calendar/) · [OSU mobile academic calendar](https://content.osu.edu/v2/calendar/academic)

```sh
pnpm user-data:migrate
pnpm user-data:migrate --apply
pnpm calendar:sync
pnpm calendar:sync --apply
```

Both commands default to preview; `--apply` writes to the configured database. Development uses `_dev` schemas. For a deliberate production operation, add `--production` with the production database configuration. The catalog workflow is scheduled every four hours and runs calendar sync independently after search preparation, including when an earlier source step fails; retries and response validation preserve existing rows on source failure. Monitor the workflow rather than assuming every external source succeeds.

A successful sync writes changed rows only. If more than 10% of previously stored IDs in the requested dates disappear and more than five IDs are affected, the transaction rolls back. Compare the years and sessions returned by the Registrar before retrying.

Private `calendar` and `calendar_link` tables are in `osu_identity` / `osu_identity_dev`. Planning backups retain the same calendar snapshot for atomic account sync and recovery. Public `academic_calendar` belongs to `osu_planning` / `osu_planning_dev`. Domain schema backups include the new tables. Maintenance removes orphaned private calendars and expired/revoked links after their retention period.

Calendar URLs and events are private account data until shared. They are readable by the application server and are not end-to-end encrypted. A private source URL may itself be a credential. Calendar pages and portals mask replay content; analytics exclude private event text, source URLs and capability values.

For local inspection without uploading a file, run `node scripts/calendar/inspect.mjs /path/to/calendar.ics`; it prints aggregate event and round-trip counts only. See [testing](../testing.md) for offline regression commands.

## Interface and import behavior

Select an event to inspect the source, date, time zone, location, notes and actions in a side panel or a phone bottom sheet. An editable event opens its form in the same panel. Official and subscribed events are read-only and can offer an editable copy. Closing with a changed draft asks whether to discard it. Focus returns to the original control when it is still present. Sharing lists calendar and category choices and publication state. If clipboard access fails, a visible link field remains available.

Remote DNS pinning supports Node.js single-address and automatic-family lookup contracts. Canvas links with `#assignment_` are recognized as assignments. ICS import keeps the first supported event category (class, assignment, exam, holiday or event); unrecognized categories become event. Export retains that normalized category and HTTP(S) source links; a zero-duration deadline shows a single time rather than an identical start/end range.

## Responsive calendar details and no-class days

Official registrar all-day events explicitly marked as no classes keep their all-day heading and shade the entire corresponding day column with a pale diagonal pattern in the source color. Date-only ends remain exclusive, independent of the viewer's timezone. An office closure without a no-class flag and an ordinary personal all-day event do not gain this treatment.

Each event chooses its information density from its actual width and height. Wider/taller rectangles show the full title, exact time, location and session; narrow lanes retain the course identity and expose full details through the accessible label and detail panel. Duration rectangles preserve the time scale: minimum card heights must not create apparent conflicts between non-overlapping classes. Point events retain their separate target-size policy.

Sitewide native vertical scroll chaining is defined in `src/styles/scroll-chain.css`. Scrollable content yields to its scrollable ancestor at the real boundary, with intentional dialog boundaries retaining background isolation. Same-origin embedded documents use a shared boundary bridge because native scrolling cannot cross those document boundaries reliably. The shared utility replaces page-specific wheel/gesture interception; it cannot access cross-origin document internals.

Course-detail swipe navigation follows registered visible tabs, including syllabus. The evaluation-source selector names official OSU evaluations and RMP reviews separately and labels each source's counts rather than combining unlike metrics.
