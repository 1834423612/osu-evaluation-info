---
name: WahO!
description: A clear bilingual workspace for OSU course decisions.
colors:
  scarlet: "#ba0c2f"
  navigation: "#241f2e"
  canvas: "#faf8f3"
  surface: "#fffdf9"
  ink: "#282331"
  muted: "#615a64"
  line: "#ded8d1"
  accent-soft: "#fbece7"
  success: "#1c674d"
typography:
  page-title:
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: "2.25rem"
  section-title:
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
  card-title:
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  course-title:
    fontSize: "1.125rem"
    lineHeight: "1.625rem"
  body:
    fontSize: "1rem"
    lineHeight: "1.625rem"
  control:
    fontSize: "0.875rem"
    lineHeight: "1.375rem"
  meta:
    fontSize: "0.8125rem"
    lineHeight: "1.125rem"
  chart-code:
    fontSize: "0.5rem"
    lineHeight: 1
  chart-code-dense:
    fontSize: "0.4375rem"
    lineHeight: 1
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
spacing:
  unit: "4px"
  small: "8px"
  medium: "16px"
  large: "24px"
---

# WahO! design system

English · [简体中文](DESIGN.zh-CN.md) · [Product](PRODUCT.md) · [Documentation](docs/README.md)

## Overview

WahO! helps readers search, compare and organize course information. Its working interface prioritizes readable data, familiar controls and stable layouts. Scarlet provides a consistent accent; the mascot stays secondary to the task. Product facts and source boundaries live in [PRODUCT.md](PRODUCT.md).

This guide is normative for new and changed interfaces. The runtime tokens in [globals.css](src/app/globals.css) are the implementation source of truth; update this guide and its Chinese counterpart when changing them.

## Colors

Use `bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border` and related Tailwind theme utilities. The canvas is warm ivory `#faf8f3`, surfaces use `#fffdf9`, primary text is `#282331`, secondary text is `#615a64`, and borders are `#ded8d1`. Content actions and focus rings use Scarlet `#ba0c2f`. Navigation uses deep plum `#241f2e`, light labels and a warm underline for the current destination. The soft accent is `#fbece7`.

Reserve success green `#1c674d`, warning and destructive colors for meaningful states. Pair color with text or an icon. Preserve source identities and warning semantics; color alone must not imply a confirmed instructor match.

## Typography

Use the system stack defined by `--font-sans`: `-apple-system`, `BlinkMacSystemFont`, `Segoe UI`, `Noto Sans SC`, `Microsoft YaHei`, Arial, sans-serif. Do not introduce a separate display font. Official syllabus rendering and exported documents retain their own source and print rules.

| Role | Utility | Size | Use |
| --- | --- | --- | --- |
| Page heading | `text-page-title` | 28/36 px, 24/32 below 640 px | One primary `h1` per page |
| Section heading | `text-section-title` | 20/28 px | `h2` and major workspace sections |
| Card heading | `text-card-title` | 16/24 px | `h3`, card titles and smaller headings |
| Long course heading | `text-course-title` | 18/26 px | Left-aligned wrapping title trigger |
| Reading text | `text-body` | 16/26 px | Long prose and source text |
| Interface copy | `text-control` | 14/22 px on desktop, 15/24 on phones | List content and short paragraphs |
| Actions and fields | `text-control` | 14/22 px on desktop. On phones, actions use 13/18 px and editable text uses 14/20 px | Single-line actions, menus, selectors and text fields. Heading triggers inherit their heading type. |
| Metadata | `text-meta` | 13/18 px | Dates, counts and secondary facts |
| Simulation event labels | Measured per event | 7–13 px | Week grid only, with full details in the agenda |

Use the shared scale rather than arbitrary sizes to compress a crowded screen. Keep numerical comparisons aligned with tabular figures. Let bilingual labels wrap before shrinking text.

Fit the course code and time first. Add title and location only when they fit. Keep the event’s full accessible name and a readable agenda even when no label fits. Reserve this size range for spatial labels.

## Layout

Use a 4 px spacing rhythm, normally 8, 12, 16, 24 and 32 px. Keep headings, toolbars and primary content aligned. Use one page header with actions beside it on wide screens and wrapped below it on phones. Use existing workspace containers rather than independent section widths.

Use flexible grids, `min-w-0`, wrapping controls and bounded overflow for long data. On phones, keep the key identity and action visible and open details in an accessible dialog or sheet. Tables, comparisons, calendars and source documents may scroll within bounded regions. Avoid page-wide horizontal overflow. Place empty, loading and error states where results appear, with the relevant next action.

## Elevation & Depth

Surfaces use borders and tonal separation. Reserve panel and popover shadows for overlapping sheets, menus and dialogs; do not make every row a raised card. Use shared 120/180/220 ms motion timings where movement explains state. Respect reduced motion and preserve native scrolling.

## Shapes

Use the shared 6/8/12/16 px radius scale. Controls normally use 8 px corners, panels 12–16 px. Pills communicate compact state or grouping; they do not replace headings. Keep borders quiet and consistent.

## Components

- Use [PageHeader and SectionHeading](src/components/ui/page-header.tsx) for heading semantics and spacing. Optional descriptions must add information.
- Use [Button](src/components/ui/button.tsx) and existing shared input, choice, dialog and sheet components. Variants define consistent states, focus, disabled behavior and sizing inside the component.
- Keep semantic type roles registered as font sizes in [the class merger](src/lib/utils.ts). A foreground color must not remove `text-control`, `text-meta` or another size role.
- Use [Iconify](src/components/ui/icons.tsx). Common icons are bundled; additional `collection:name` icons can load on demand. Hide decorative icons from assistive technology and label controls whose meaning depends on an icon.
- Show actual source, age and uncertainty where they affect decisions. Translation settings retain provider choices. Summaries prioritize readable content, failures and recovery actions.
- Conflict review shows changed fields, side-by-side values and explicit choices. Long comparisons stay within bounded scrolling regions.
- A public destination appears once among visible header links and expanded menus. Complementary breakpoints move planning and calendar between direct links and their menu. Course filters open from the results toolbar at every size; detail panels retain a viewport-bounded reading width.

### Choosing the right interaction

Check the relevant product or design-system guidance in [interaction patterns](docs/design/interaction-patterns.md) before changing a workflow. Use the same task and data volume when evaluating a pattern. Record the reference and how it applies. Check both languages with a keyboard and a touchscreen, including a filled field, a long name, a failed request and short landscape heights.

- Search has its own visible input surface and a magnifier. Let the whole surface focus the input. Keep scope, filters and clear actions distinguishable. Label text outside the field must remain meaningful after typing.
- Ordinary text fields use a visible boundary and a clear focus indicator. For editorial titles and names use an edit glyph, baseline and insertion caret. A placeholder alone cannot identify a filled field. Show the disclosure control on a populated choice. Make mobile text entry at least 16 px when possible.
- Use aligned rows and restrained separators for comparisons. Reserve an illustration for a page’s subject, a cover or an empty state. Keep the course code, professor strip, seat cells, seven-day schedule and individual term charts in the course workflow.
- Aim for 44 px touch targets. Keep keyboard focus clear of sticky headers and action bars. Scroll long decisions inside the dialog and return focus on dismissal.
- Keep Back to top stable as text, cards and the footer scroll by. Only visible fixed tools and currently pinned sticky controls can displace it. Preserve zoom and the user’s chosen launcher position.
- Use shared choices, checkboxes, switches and confirmation dialogs. Provide a visible focus ring and a name for each control, including icon buttons.

### Lists, discussions and feedback

- Public pathways lead with four-year load, key differences and plan choice. Pair orange, mint and blue with season names and icons on white semester panels. Keep a key for degree requirements (BDP), general education (GE) and credit status within reach.
- Choose two plans from the cards or the comparison bar below the header navigation. Start at 0/2 and show results only after Compare. Align A (teal) and B (purple) by calendar term, leaving space for added summers. Keep personal comparisons private.
- In the semester editor, separate course placement, version checks and shared settings. Start blank or from a major template. Reuse the reader for previews and identify author examples.
- Never put course requirements, offerings or sources in a long accordion under a course row anywhere on the site. Keep short states and clear actions visible. Use a focus-managed side sheet or mobile bottom sheet with tabs for details. Return focus on dismissal.

Keep shared navigation, system fonts, keyboard controls and focus rings. These three workspaces use their own palettes and layouts. Keep the artwork outside the reading order. Use motion only for a change of state and honor reduced motion.

- Community lists use a warm paper surface (`#fffdf8`) and a plum masthead (`#282233`). Align the discovery heading, creation button and first cover to the same gutter. Set the heading at 30px on phones, 36px on tablets and 44px on desktop. A stack of subject notebooks, a pencil and a weekly timetable anchor the illustration. Repeat the timetable behind the detail cover. Give icon covers a spine, ribbon and page edges. Keep photo covers free of decoration.
- Show covers by default and align author and count columns in the desktop list view. Tint the detail masthead with the chosen cover color. Distinguish section numbers from item numbers, align ratings with course actions and show full notes in the course sheet. Use the full reading width when the sidebar has no content. Pair cover and audience settings with inline course titles, notes and ratings in the editor. Compare versions side by side or stacked on phones, with an explicit choice for each conflict.
- In the editor, place the title beside the cover with an inline byline and a compact visibility control. Keep formatting with the introduction. Offer suggestions before custom labels and retain full folder names and counts at 320 px. Keep a term optional for recommendations. Label dated sections explicitly. Show a separate publish or contribution action after forking. Give each conflict a stable location, the source value, both edits and a recoverable decision. Keep the list visible across version comparison.
- Discussions use lined paper and three intent marks. These marks describe the comment. A speech bubble opens the thread. A pencil sends feedback to the site team. Use teal and berry arrows with a selected state for voting. Place RMP totals on their own read-only text line. Reserve the WahO! source label for views where the two counters could be confused. Put a course-wide or single-term choice above the comment field and keep the label visible on the resulting comment.
- Feedback uses navy (`#10274d`), blue actions and cyan selection marks. Label each topic with text and an icon. Let people move the launcher by dragging or arrow keys and cancel with Escape. Hide it in review inboxes. Pair a compact queue with a reading pane and open selected items on phones.

## Do's and Don'ts

- Put Tailwind utility classes directly in each rendered element's `className`. Compose conditional utilities there. Shared component variants may remain inside their own component implementation.
- Do not create `*.styles.ts`, exported style dictionaries, cross-file class maps, CSS Modules or feature stylesheets for component appearance. Do not hide component styling behind semantic CSS selectors.
- Global CSS is limited to `@theme` tokens, base/reset rules and CSS-only keyframes, scrolling or print/document output. A stable test or interaction hook must not become a second styling system.
- Use short, concrete English and Simplified Chinese labels for facts, states and actions. Avoid decorative eyebrow text, repeated source explanations, implementation jargon and routine promotional copy. Keep necessary operational status and actionable errors.
- Provide visible labels, semantic headings, keyboard operation, focus indicators, associated errors and adequate contrast. Keep source text on translation failure and protect unfinished forms.
- Verify desktop and phone widths, keyboard focus, long bilingual text and relevant loading/error states. See [testing](docs/testing.md) and [interface motion](docs/design/interface-motion.md).

## Component adoption

File paths are relative to `src/components/`. daisyUI 5 uses the `d-` prefix with themes disabled and only `stat` and `radialprogress` enabled. The display components share the product text, surface and border tokens. Restore the official skill from the project lock with `npx skills install --frozen-lockfile -a codex`.

| Control | Shared implementation | Rendered examples | Variants and exceptions |
| --- | --- | --- | --- |
| Page landmark and heading | `layout/app-shell.tsx`, `ui/page-header.tsx` | Course search, planning, calendars, account, admin, legal, guides, 404 | Workspace, form and reading widths. Teacher identity and signed-in account headers also carry actions specific to that person. |
| Filters and fields | `ui/workspace-panel.tsx`, `ui/search-field.tsx`, `ui/choice-select.tsx`, `ui/select.tsx` | Faculty library, catalog updates, course search and popular subjects | Submit a filter form or commit a choice. The course facet panel also represents active filters and owns the responsive filter Sheet. |
| Buttons and menus | `ui/button.tsx`, `layout/resources-menu.tsx` | Every primary navigation menu, account, saved items, admin | Primary, secondary, outline, ghost, destructive and link actions. Menu rows retain Radix keyboard navigation. |
| Overlays and tabs | `ui/workspace-dialog.tsx`, `ui/sheet.tsx`, `ui/drawer.tsx`, `ui/tabs.tsx` | Course detail, saved folders, sharing, transfers, planning and account | Modal editor, side panel or bottom drawer by task and viewport. The share Popover and translation menu keep their specialized actions. Transfer drafts compare item keys and expiry. |
| Course summary | `catalog/course-summary.tsx`, `catalog/course-card.tsx`, `evaluations/rating-summary.tsx`, `rmp/rmp-course-preview.tsx`, `translation/translate-text.tsx` | Search and saved courses | Identity, feedback and meeting regions. Preserve each section's meetings and date ranges. Separate the official and RMP score scopes. The expanded panel provides source detail. |
| Schedule and degree progress | `calendar/calendar-agenda-row.tsx`, `planning/planning-workspace.tsx` | Calendar list, plan overview | Auto-height agenda rows. The prefixed daisyUI radial progress represents the completed course count and has an adjacent text equivalent. The timetable retains true-duration geometry. |
| Numeric summaries | `ui/workspace-panel.tsx` | Faculty profile and admin statistics | The prefixed daisyUI stat uses a compact label, value and optional unit. Unknown ratings display as missing. A recorded zero is meaningful for event totals. |
| Content and states | `ui/workspace-panel.tsx`, `ui/page-status.tsx`, `brand/empty-result.tsx`, `ui/skeleton.tsx` | Diagnostics, admin pages, transfers, 404, page error, search and faculty results | Inline notice or error, result-list empty state, full-page recovery and loading skeleton. Permission, incomplete link and expired share messages stay specific to the attempted operation. |

### Course and translation controls

Preview up to two published meeting arrangements. Prefer sections with posted days and both times, then order by section number, class number and ID. Each row identifies its section. Group additional date ranges only within the same section, weekdays, time and location. Keep the remaining arrangements expandable in the card. Center the three course-detail tabs. Translation settings pair control-sized titles with 12/18 descriptions. Bilibili model names and marks use the accessible brand pink.

### Catalog, calendar and reading layouts

The horizontal header keeps the course, saved, personal and guide menus. Page actions sit beside the heading and wrap on phones. The footer carries project identity, source and legal links. Each catalog card starts with its code, term and actions. Put the title on its own line. Keep the course drawer header and tab strip close in tone. Give each section filter a heading and outlined choices, with room for long delivery modes to wrap. Its middle section places official and RMP evidence beside a separate instructor group and section overview. Below 640px of card width the groups stack. The meeting preview spans the bottom in both list and grid views.

Use at most four overlapping directory avatars, with initials for missing photos and an overflow count. Show one seat indicator per loaded section. Label partial rosters and give each observed status a count in text. Only verified availability can supply a seat color. Keep unverified sections hatched. Display the official instrument, sample and term with its score. Keep RMP quality and difficulty tied to their respective samples. Separate the instructor's identity, current course context and contact actions. Include the time window, sample and assignment status. Use positive, negative and neutral to label the tag counts. Never split a number across lines.

The main field accepts course codes, topics and instructor names. Show which instructors match in the catalog and keep RMP profile links labelled separately. Offer direct access to common search fields alongside the keyword input. On desktop the facet panel expands inside the results workspace. On narrow screens facets use the shared Sheet. Each category has its own heading and selectable rows. The desktop panel and phone Sheet keep their height while categories change. On phones, choose a group entry to see its options and use Back to return to the same entry. Facet headings retain the official title. Chinese adds a smaller muted explanation on the next line. Options retain their source labels, including Daytime and Evening.

Keep the calendar's selection tint close to the source color. Open details and editing in one sheet. A changed draft needs a discard decision. Keep the semester board ahead of tools on phones. Pair each planning suggestion with its evidence, conflicts and workload. Give forecasts a text label and a separate total from confirmed units. Scope bookmarks by subject. A delayed folder picker must respect the user's new focus and dismiss if its trigger disappears. Reading pages use an article and a contents column; the field guide exposes a topic selector on phones. Account permissions and their audit history share the shadcn table from the table-list reference. Its scroll container, header, row and cell are implemented in [Table](src/components/ui/table.tsx). Numeric columns use tabular figures. The progress ring binds its percentage to the prefixed daisyUI variable `--d-value`.

| Control | Shared file | Live surfaces | Variant and retained behavior |
| --- | --- | --- | --- |
| Content tabs | `ui/tabs.tsx` | Course and planner details, RMP faculty periods, saved, syllabus, popular and admin reports | shadcn New York Radix Tabs. Course tabs center as a group, source choices have a sample line, and the course dialog retains swipe navigation. |
| Single and multiple choices | `ui/toggle-group.tsx`, `ui/toggle.tsx` | RMP library and admin, section filters, sign-in, collection icons, sharing, planner tools, history and syllabus | Controlled single values and multi-select sets. Single-choice category strips scroll horizontally with their labels and counts on one line. Multiple-choice filters can wrap. Receiver filters use the spaced outline variant. |
| Choices and confirmations | `ui/choice-select.tsx`, `ui/checkbox.tsx`, `ui/switch.tsx`, `ui/radio-group.tsx`, `ui/confirmation.tsx` | Planner, course sections, surveys, saved items, calendar and admin | Share keyboard, focus and disabled states. Mark partial selection explicitly. Name each color and mark the selected one. |
| Week strip | `catalog/meeting-strip.tsx`, `catalog/sections-panel.tsx` | Course summaries, course and planner section details | Seven adjoining read-only cells with 12px localized labels and full weekday names for screen readers. English and Chinese use widths appropriate to their labels. Interactive filters keep their own touch targets. |
| Translation model choice | `translation/translate-text.tsx` | Header, course and feedback translation | A Radix submenu holds the model choices on desktop and touch devices. Keyboard entry focuses the current model; Escape returns to the parent menu. Bilibili keeps its brand mark and color. |

Week and month calendars anchor events to the dates they cover. Selecting a day reveals its agenda with full titles. A date marker identifies today in Eastern Time. Desktop week events use one course-code size. On phones, the room available inside each timed event determines how many complete lines of time, course title and location fit. Timetables retain true event geometry. Drag ordering, weighted feedback, syllabus navigation and translation keep their domain components. Faculty statistics and degree progress use prefixed daisyUI stat and radial-progress.

Course descriptions place translation actions on the next line. The Bilibili source badge shows the API name, with the actual model available in its tooltip. Escaped line endings become paragraph breaks in translated prose. Original and translated previews share the same line limit. The title has a visible detail affordance and the card surface opens the same detail view. Source summaries keep their sample sizes next to their scores. The feedback key distinguishes praise, caution, mixed and descriptive tag mentions. Expanded schedules show six arrangements per page, with direct range selection. Disclosure icons sit beside their current value. The footer’s update popover pairs the timestamp with a daisyUI badge for the short build identifier. Closing a sticky navigation menu restores focus at the current scroll position.

The header stacks its name and slogan at every width. The slogan scales down beside mobile actions. Course updates use two short filters per row on phones. Each shared Select fits its value, with the indicator beside it. Campus menus place All campuses first wherever it is a valid choice. Each row pairs its icon with the official English name. The Chinese interface adds a muted 12px translation below it. The closed trigger shows one localized line. Each filter category has a visible boundary in both the desktop rail and the phone Sheet. The term icon appears in the trigger and its choices. History groups activity by date and aligns selection, time, icon, title, context and removal in columns. Long titles keep their accessible name. Recent searches and history show the term, campus, filters and sort. Long rows can scroll horizontally. Favorite conflicts show the field and both versions together.

A generated share URL appears in a selectable field, accompanied by a copy confirmation when the clipboard write succeeds. Phones with native sharing also offer a system share action. Update notices remain reachable when a dialog is open. The calendar source list pairs real week previews with source actions, placing the actions below the preview on phones. The semester board and account sections use the available page width.

### Semester planning and simulation

- Search and planning share [CourseDetailDrawer](src/components/catalog/course-detail-drawer.tsx) and [CourseDetailWorkspace](src/components/catalog/course-detail-workspace.tsx). Keep code, credits, course ID and compact actions at the top. Contain long section tables within the panel. Planning adds the selected-term action.
- Keep session labels intact, align credits to the right and group final grade with its action. Keep optional notes secondary. Preserve repeated attempts, imported evidence and conflicting records. Allow hidden unassigned records to be restored.
- Put term, campus and course count together. Let people block time by weekday, lock classes and review conflicts. On phones, switch between settings and results. Pair the Eastern time grid with an agenda, week details and a separate list of self-paced and time-pending classes. Offer an explicit choice to save a new schedule or replace an existing one.
