// Shared by the course drawer and the planner’s section list.
export function WorkspaceAppearance() {
  return <style href="course-detail-workspace" precedence="workspace">{appearance}</style>;
}

const appearance = `
.waho-detail {
  --dw-bg: light-dark(#ffffff, #191b1e);
  --dw-surface: light-dark(#f7f8fa, #22252a);
  --dw-soft: light-dark(#f1f3f5, #2b2e34);
  --dw-text: light-dark(#20252b, #e9edf3);
  --dw-muted: light-dark(#65707a, #abb3bf);
  --dw-line: light-dark(#e0e4e8, #393e46);
  --dw-brand: light-dark(#a92943, #f08fa2);
  --dw-brand-soft: light-dark(#faf0f2, #3b262f);
  --dw-green: light-dark(#24765d, #91d7bd);
  --dw-green-soft: light-dark(#edf6f1, #24372f);
  --dw-blue: light-dark(#386584, #a0cae5);
  --dw-blue-soft: light-dark(#edf3f8, #253442);
  --dw-amber: light-dark(#88601d, #e9c176);
  --dw-amber-soft: light-dark(#fbf5e8, #3e3423);
  --dw-red: light-dark(#a52e42, #f3a1af);
  --dw-red-soft: light-dark(#fbf0f2, #442c34);
  --primary: var(--dw-brand);
  --primary-foreground: light-dark(#fff, #22171b);
  --background: var(--dw-bg);
  --foreground: var(--dw-text);
  --card: var(--dw-bg);
  --card-foreground: var(--dw-text);
  --muted: var(--dw-muted);
  --muted-surface: var(--dw-surface);
  --ink: var(--dw-text);
  --surface: var(--dw-bg);
  --canvas: var(--dw-bg);
  --accent-soft: var(--dw-brand-soft);
  --muted-foreground: var(--dw-muted);
  --secondary: var(--dw-soft);
  --secondary-foreground: var(--dw-text);
  --accent: var(--dw-brand);
  --accent-foreground: var(--dw-brand);
  --border: 1px;
  --line: var(--dw-line);
  --subtle-surface: var(--dw-surface);
  --ring: var(--dw-brand);
  font-family:
    Inter,
    -apple-system,
    BlinkMacSystemFont,
    "Segoe UI",
    "Noto Sans SC",
    sans-serif;
  color: var(--dw-text);
  font-size: 14px;
  line-height: 1.5;
  min-width: 0;
  text-align: left;
  color-scheme: light dark;
  overflow-wrap: anywhere;
}
.waho-detail * {
  box-sizing: border-box;
}
.waho-detail [hidden] {
  display: none !important;
}
.waho-detail h2,
.waho-detail h3,
.waho-detail p,
.waho-detail dl,
.waho-detail dd {
  margin: 0;
}
.waho-detail button,
.waho-detail input {
  font: inherit;
}
.waho-detail button {
  cursor: pointer;
}
.waho-detail button:disabled {
  cursor: default;
  opacity: 0.5;
}
.waho-detail a {
  color: var(--dw-brand);
  text-decoration: none;
}
.waho-detail a:hover {
  text-decoration: underline;
}
.waho-detail button:focus-visible,
.waho-detail a:focus-visible,
.waho-detail input:focus-visible,
.waho-detail summary:focus-visible {
  outline: 2px solid var(--dw-brand);
  outline-offset: 3px;
}
.waho-detail input[type="checkbox"],
.waho-detail input[type="radio"] {
  accent-color: var(--dw-brand);
}
.waho-detail .dw-muted {
  color: var(--dw-muted);
}
.waho-detail .dw-small {
  font-size: 12px;
}
.waho-detail .dw-tabular {
  font-variant-numeric: tabular-nums;
}
.waho-detail .dw-inline {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  min-width: 0;
}
.waho-detail .dw-button,
.waho-detail .dw-text-button,
.waho-detail .dw-icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: auto;
  min-height: 32px;
  padding: 5px 9px;
  font-size: 12px;
  line-height: 20px;
  border-radius: 6px;
  box-shadow: none;
  white-space: normal;
  flex-shrink: 0;
}
.waho-detail .dw-button {
  border: 1px solid var(--dw-line);
  background: var(--dw-bg);
  color: var(--dw-text);
}
.waho-detail .dw-text-button,
.waho-detail .dw-icon-button {
  background: transparent;
  border: 1px solid transparent;
  color: var(--dw-muted);
}
.waho-detail .dw-icon-button {
  width: 32px;
  padding: 6px;
}
.waho-detail .dw-text-button:hover,
.waho-detail .dw-icon-button:hover,
.waho-detail .dw-button:hover {
  background: var(--dw-surface);
  color: var(--dw-brand);
}
.waho-detail .dw-icon-button[aria-pressed="true"],
.waho-detail .dw-text-button[aria-pressed="true"] {
  color: var(--dw-brand);
  background: var(--dw-brand-soft);
}
.waho-detail .dw-primary {
  background: var(--dw-brand);
  color: var(--primary-foreground);
  border-color: var(--dw-brand);
}
.dw-workspace {
  background: var(--dw-bg);
  border: 1px solid var(--dw-line);
  border-radius: 14px;
  box-shadow: 0 10px 38px light-dark(#2a33430b, #00000020);
  overflow: clip;
  container-type: inline-size;
  container-name: details;
}
.dw-header {
  position: relative;
  padding: 20px 24px 17px;
  background: var(--dw-bg);
  border-bottom: 1px solid var(--dw-line);
}
.dw-eyebrow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px 0;
  padding-right: 36px;
  font-size: 12px;
  line-height: 20px;
  color: var(--dw-muted);
}
.dw-eyebrow strong {
  font-weight: 650;
  color: var(--dw-brand);
}
.dw-eyebrow > span:before {
  content: "·";
  padding: 0 7px;
  color: var(--dw-muted);
}
.waho-detail .dw-title {
  font-size: 21px;
  line-height: 1.35;
  font-weight: 620;
  letter-spacing: -0.025em;
  margin: 6px 30px 12px 0;
  text-align: left;
}
.dw-header-meta {
  display: flex;
  align-items: center;
  gap: 8px 16px;
  flex-wrap: wrap;
}
.dw-identity-facts {
  margin: 0 !important;
  gap: 8px !important;
  flex: 0 1 auto !important;
}
.dw-identity-facts > span,
.dw-identity-facts > button {
  align-self: center;
  line-height: 17px !important;
  white-space: nowrap;
  min-height: 29px !important;
  border-radius: 5px !important;
  padding: 4px 7px !important;
  font-size: 12px !important;
  background: var(--dw-surface) !important;
}
.dw-identity-facts code {
  font-size: 12px !important;
}
.dw-header-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}
.dw-header-actions .dw-button,
.dw-header-actions .dw-text-button {
  min-height: 30px;
}
.dw-header-actions .dw-icon-button {
  width: 30px;
  min-height: 30px;
}
.waho-detail .dw-close {
  position: absolute;
  top: 17px;
  right: 16px;
}
.dw-nav-shell {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 51px;
  border-bottom: 1px solid var(--dw-line);
  background: var(--dw-bg);
  padding: 0 14px;
}
.dw-main-tabs {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 22px;
  min-width: 0;
}
.dw-main-tab {
  min-width: 0;
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 50px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  color: var(--dw-muted);
  white-space: nowrap;
}
.dw-main-tab:after {
  position: absolute;
  content: "";
  height: 2px;
  bottom: 0;
  left: 6px;
  right: 6px;
  border-radius: 2px;
  background: transparent;
}
.dw-main-tab[data-state="active"] {
  color: var(--dw-brand);
  font-weight: 600;
}
.dw-main-tab[data-state="active"]:after {
  background: var(--dw-brand);
}
.dw-tab-content {
  padding: 22px 24px 26px;
  outline: none;
}
.dw-evaluations {
  padding-top: 18px;
}
.dw-course-description {
  font-size: 13px;
  line-height: 1.75;
}
.dw-course-description p {
  margin: 0;
}
.dw-course-context {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  margin-bottom: 20px;
}
.dw-course-context > div {
  margin: 0 !important;
  font-size: 12px !important;
}
.dw-attributes {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dw-attributes li {
  font-size: 11px;
  color: var(--dw-muted);
  padding: 2px 7px;
  border: 1px solid var(--dw-line);
  border-radius: 4px;
  background: var(--dw-surface);
  line-height: 18px;
}
.dw-watch {
  background: var(--dw-surface);
  border: 1px solid var(--dw-line);
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 14px;
}
.dw-watch-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.dw-watch-label {
  display: flex;
  align-items: center;
  gap: 9px;
  cursor: pointer;
}
.dw-watch-label > span {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 10px;
}
.dw-watch-label strong {
  font-size: 13px;
  font-weight: 600;
}
.dw-watch-label small {
  font-size: 12px;
  color: var(--dw-muted);
}
.dw-watch-label input {
  appearance: none;
  position: relative;
  width: 31px;
  height: 19px;
  min-width: 31px;
  border: 1px solid var(--dw-line);
  background: var(--dw-line);
  border-radius: 20px;
  margin: 0;
}
.dw-watch-label input:after {
  content: "";
  width: 13px;
  height: 13px;
  position: absolute;
  left: 2px;
  top: 2px;
  border-radius: 50%;
  background: light-dark(#fff, #dfe6ef);
  box-shadow: 0 1px 2px #0002;
}
.dw-watch-label input:checked {
  background: var(--dw-brand);
  border-color: var(--dw-brand);
}
.dw-watch-label input:checked:after {
  transform: translateX(12px);
}
.dw-seat-watch > div {
  padding: 10px 0 0 !important;
  margin: 10px 0 0 !important;
  border: 0 !important;
  border-top: 1px solid var(--dw-line) !important;
  border-radius: 0 !important;
  background: transparent !important;
  font-size: 12px !important;
}
.dw-seat-watch > div > p {
  font-size: 11px !important;
  margin: 4px 0 6px !important;
  color: var(--dw-muted) !important;
}
.dw-seat-watch > div > div:last-child {
  margin: 0 !important;
}
.dw-seat-watch button {
  min-height: 29px !important;
  font-size: 12px !important;
  padding: 3px 8px !important;
}
.dw-seat-watch .ui-components-catalog-seat-watch-panel-primary {
  background: var(--dw-brand) !important;
  color: var(--primary-foreground) !important;
}
.dw-filter-box {
  border: 1px solid var(--dw-line);
  border-radius: 8px;
  margin-bottom: 20px;
  background: var(--dw-bg);
}
.dw-filter-heading {
  display: flex;
  gap: 7px;
  align-items: center;
  flex-wrap: wrap;
  padding: 4px 8px;
}
.dw-filter-heading > .dw-text-button:first-child {
  color: var(--dw-text);
  font-weight: 600;
}
.dw-filter-note {
  font-size: 11px;
  color: var(--dw-muted);
  margin-left: auto;
}
.dw-count {
  background: var(--dw-brand-soft);
  color: var(--dw-brand);
  border-radius: 4px;
  padding: 0 5px;
  font-size: 11px;
  line-height: 18px;
}
.dw-filter-content {
  display: grid;
  gap: 10px;
  padding: 10px 12px 12px;
  border-top: 1px solid var(--dw-line);
}
.dw-filter-line {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: 6px;
  align-items: center;
}
.dw-filter-label {
  white-space: nowrap;
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--dw-muted);
}
.dw-choices {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.dw-choice {
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--dw-line);
  background: var(--dw-bg);
  color: var(--dw-text);
  border-radius: 5px;
  padding: 3px 8px;
  font-size: 12px !important;
  line-height: 20px !important;
}
.dw-choice[aria-pressed="true"] {
  background: var(--dw-brand-soft);
  border-color: color-mix(in srgb, var(--dw-brand) 40%, var(--dw-line));
  color: var(--dw-brand);
}
.dw-choice:hover {
  background: var(--dw-surface);
}
.dw-day-choice {
  min-width: 36px;
}
.dw-time-preferences {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 20px;
  padding-top: 10px;
  border-top: 1px solid var(--dw-line);
}
.dw-time-control {
  display: flex;
  align-items: center;
  gap: 7px;
}
.dw-check {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  font-size: 12px;
  line-height: 20px;
}
.dw-check input {
  width: 14px;
  height: 14px;
  margin: 0;
}
.dw-time-control .dw-field label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.dw-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.dw-field > label {
  font-size: 11px;
  line-height: 16px;
  color: var(--dw-muted);
}
.dw-inline-field {
  flex-direction: row;
  align-items: center;
  gap: 7px;
}
.dw-select {
  display: flex;
  align-items: center;
  min-height: 30px !important;
  height: auto !important;
  max-width: 100%;
  font-size: 12px !important;
  line-height: 20px !important;
  padding: 4px 8px !important;
  border: 1px solid var(--dw-line) !important;
  border-radius: 5px !important;
  box-shadow: none !important;
  background: var(--dw-bg) !important;
  color: var(--dw-text) !important;
  gap: 8px !important;
}
.dw-select-popup {
  z-index: 80;
  max-height: 300px !important;
  border: 1px solid var(--dw-line);
  background: var(--dw-bg);
  color: var(--dw-text);
  box-shadow: 0 6px 24px #0002;
}
.dw-option {
  font-size: 12px !important;
  min-height: 30px;
  padding: 6px 26px 6px 8px !important;
  line-height: 18px;
}
.dw-option[data-highlighted] {
  background: var(--dw-surface) !important;
  color: var(--dw-text) !important;
}
.dw-list-heading,
.dw-syllabus-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  margin-bottom: 10px;
}
.dw-list-heading > span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.dw-list-heading small {
  font-size: 11px;
}
.dw-section-list {
  padding: 0;
  margin: 0;
  list-style: none;
  display: grid;
  gap: 10px;
}
.dw-section {
  border: 1px solid var(--dw-line);
  border-radius: 9px;
  background: var(--dw-bg);
  min-width: 0;
}
.dw-section[data-focused="true"] {
  outline: 2px solid color-mix(in srgb, var(--dw-brand) 45%, transparent);
  outline-offset: 2px;
}
.dw-section[data-matches="false"] {
  background: var(--dw-surface);
}
.dw-section-grid {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) minmax(210px, 1.3fr) minmax(
      140px,
      0.78fr
    );
  gap: 18px;
  padding: 15px 14px;
}
.dw-section-identity {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  min-width: 0;
}
.dw-row-check {
  min-width: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 28px;
}
.dw-row-check input {
  width: 16px;
  height: 16px;
  margin: 0;
}
.dw-section-expand {
  display: flex;
  align-items: flex-start;
  gap: 3px;
  text-align: left;
  background: transparent;
  color: var(--dw-text);
  padding: 1px 0;
  border: 0;
  min-height: 34px;
}
.dw-section-expand > svg {
  margin-top: 3px;
  flex-shrink: 0;
  color: var(--dw-muted);
}
.dw-section-expand > span {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.dw-section-expand strong {
  font-weight: 600;
  font-size: 13px;
  line-height: 20px;
}
.dw-section-expand small {
  font-size: 11px;
  line-height: 17px;
  color: var(--dw-muted);
}
.dw-section-people {
  display: grid;
  gap: 8px;
  margin-top: 14px;
}
.dw-person {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.dw-person-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}
.dw-person-main > div {
  min-width: 0;
}
.dw-person-main strong {
  font-size: 12px;
  font-weight: 550;
  display: block;
  line-height: 18px;
}
.dw-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  background: var(--dw-blue-soft);
  color: var(--dw-blue);
  border: 1px solid color-mix(in srgb, var(--dw-blue) 14%, var(--dw-line));
  border-radius: 50%;
  font-size: 11px;
  font-weight: 600;
}
.dw-person-role {
  font-size: 11px;
  display: inline-block;
  line-height: 16px;
  color: var(--dw-green);
  margin-top: 2px;
}
.dw-teacher-save {
  width: 27px !important;
  min-height: 27px !important;
  padding: 5px !important;
}
.dw-pending-person {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--dw-muted);
}
.dw-section-meetings {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.dw-meeting {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dw-meeting-strip {
  gap: 4px 8px !important;
  align-items: center !important;
}
.dw-meeting-time {
  font-size: 12px !important;
  line-height: 18px !important;
  color: var(--dw-text) !important;
  font-weight: 600 !important;
  flex-basis: 100%;
}
.dw-meeting-time svg {
  color: var(--dw-muted) !important;
}
.dw-week-strip {
  font-size: 11px !important;
  width: 124px !important;
  min-width: 0;
  border-color: var(--dw-line) !important;
  background: var(--dw-surface) !important;
  color: var(--dw-muted) !important;
  border-radius: 3px !important;
}
.dw-week-strip .day {
  min-height: 19px !important;
  border-color: var(--dw-line) !important;
}
.dw-week-strip .day[data-active="true"] {
  background: light-dark(#424e5c, #c3d2df) !important;
  color: light-dark(#fff, #1e2934) !important;
  font-weight: 600;
}
.dw-meeting-location {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  line-height: 16px;
  color: var(--dw-muted);
}
.dw-meeting-dates {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--dw-muted);
  line-height: 17px;
  font-variant-numeric: tabular-nums;
}
.dw-section-fees {
  font-size: 11px;
}
.dw-section-fees:empty {
  display: none;
}
.dw-section-fees > span:empty {
  display: none;
}
.dw-section-seats {
  min-width: 0;
  border-left: 1px solid var(--dw-line);
  padding-left: 16px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
}
.dw-section-seats [data-section-availability] {
  display: block !important;
  font-size: 12px !important;
}
.dw-section-seats [data-section-availability] > div:nth-child(2) {
  display: grid !important;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr) !important;
  padding: 4px 0 !important;
}
.dw-section-seats [data-section-availability] small {
  font-size: 11px !important;
  line-height: 17px;
}
.dw-section-seats [data-section-availability] strong {
  font-size: 14px !important;
  font-weight: 600;
}
.dw-section-seats [data-section-availability] i {
  font-size: 11px !important;
}
.dw-section-seats [data-section-availability] time {
  font-size: 11px !important;
  line-height: 17px;
}
.dw-section-seats [data-tone] {
  font-size: 11px !important;
  padding: 2px 6px !important;
  font-weight: 600;
}
.dw-section-seats [data-tone="open"] {
  background: var(--dw-green-soft) !important;
  color: var(--dw-green) !important;
}
.dw-section-seats [data-tone="closed"] {
  background: var(--dw-red-soft) !important;
  color: var(--dw-red) !important;
}
.dw-section-seats [data-tone="waitlist"] {
  background: var(--dw-amber-soft) !important;
  color: var(--dw-amber) !important;
}
.dw-section-seats [data-positive="true"] {
  color: var(--dw-green) !important;
}
.dw-save-section {
  align-self: flex-start;
  padding: 2px 3px !important;
  min-height: 27px !important;
  font-size: 11px !important;
  color: var(--dw-brand) !important;
}
.dw-section-detail {
  border-top: 1px solid var(--dw-line);
  background: var(--dw-surface);
  padding: 12px 14px;
  border-radius: 0 0 8px 8px;
}
.dw-fee-descriptions {
  margin: 0 0 10px;
  padding: 0;
  list-style: none;
  font-size: 11px;
  color: var(--dw-amber);
}
.dw-section-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 9px 22px;
  font-size: 11px;
  line-height: 18px;
}
.dw-section-facts > div {
  min-width: 60px;
}
.dw-section-facts dt {
  color: var(--dw-muted);
  display: flex;
  align-items: center;
  gap: 4px;
}
.dw-section-facts dd {
  color: var(--dw-text);
  font-weight: 500;
}
.dw-meeting-details {
  border-top: 1px solid var(--dw-line);
  padding-top: 9px;
  margin-top: 10px;
  display: grid;
  gap: 7px;
}
.dw-meeting-details > div {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px 12px;
  font-size: 11px;
  color: var(--dw-muted);
}
.dw-meeting-details strong {
  font-size: 11px;
  font-weight: 500;
  color: var(--dw-text);
}
.dw-not-match {
  display: inline-block;
  font-size: 11px;
  color: var(--dw-amber);
  margin-top: 5px;
}
.dw-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  line-height: 18px;
  border-radius: 4px;
  padding: 1px 6px;
  color: var(--dw-muted);
  background: var(--dw-soft);
}
.dw-status-green {
  color: var(--dw-green);
  background: var(--dw-green-soft);
}
.dw-status-blue {
  color: var(--dw-blue);
  background: var(--dw-blue-soft);
}
.dw-status-amber {
  color: var(--dw-amber);
  background: var(--dw-amber-soft);
}
.dw-status-red {
  color: var(--dw-red);
  background: var(--dw-red-soft);
}
.dw-empty {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 10px;
  padding: 28px 16px;
  color: var(--dw-muted);
}
.dw-empty strong {
  color: var(--dw-text);
  font-size: 14px;
}
.dw-empty p {
  font-size: 12px;
}
.dw-syllabus-filters {
  background: var(--dw-surface);
  padding: 12px;
  border: 1px solid var(--dw-line);
  border-radius: 7px;
  margin: 12px 0;
}
.dw-syllabus-filter-fields {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.dw-syllabus-filter-fields .dw-select {
  width: 100%;
}
.dw-syllabus-filters > p {
  font-size: 11px;
  line-height: 18px;
  color: var(--dw-muted);
  margin-top: 9px;
}
.dw-syllabus-choices {
  max-height: min(46dvh, 480px);
  overflow-y: auto;
  align-content: start;
  grid-auto-rows: max-content;
  overscroll-behavior-y: auto;
  scrollbar-width: thin;
  display: grid;
  gap: 9px;
  margin-bottom: 20px;
}
.dw-many-choices {
  max-height: min(46dvh, 480px);
  overflow: auto;
  overscroll-behavior: auto;
  padding: 3px;
  scrollbar-gutter: stable;
}
.dw-syllabus-choice {
  position:relative;
  isolation:isolate;
  padding: 10px 12px;
  border: 1px solid var(--dw-line);
  border-radius: 8px;
  background: var(--dw-bg);
  min-width: 0;
}
.dw-syllabus-radio:has(input:enabled)::after {content:"";position:absolute;inset:0;border-radius:inherit;z-index:1;cursor:pointer}
.dw-syllabus-choice :is(button,a) {position:relative;z-index:2}
.dw-syllabus-choice[data-selected="true"] {
  border-color: color-mix(in srgb, var(--dw-brand) 60%, var(--dw-line));
  box-shadow: inset 3px 0 0 var(--dw-brand);
}
.dw-syllabus-choice[data-matches="false"] {
  background: var(--dw-surface);
}
.dw-syllabus-choice-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dw-syllabus-radio {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  min-height: 30px;
  cursor: pointer;
  font-size: 12px;
}
.dw-syllabus-radio input {
  width: 14px;
  height: 14px;
  margin: 0;
}
.dw-syllabus-radio strong {
  font-weight: 600;
}
.dw-syllabus-radio > span {
  font-size: 11px;
  color: var(--dw-muted);
}
.dw-syllabus-teacher {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 7px 0;
}
.dw-teacher-scores {
  margin-block-start: 5px;
  display: flex;
  gap: 5px;
  align-items: center;
  flex-wrap: wrap;
}
.dw-small-score {
  min-width: max-content;
  white-space: nowrap;
  overflow-wrap: normal;
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  line-height: 21px;
  padding: 1px 7px;
  border-radius: 4px;
  background: var(--dw-surface);
  font-size: 11px;
  color: var(--dw-muted);
}
.dw-small-score strong {
  font-size: 13px;
  line-height: 21px;
  font-weight: 600;
  color: var(--dw-text);
  font-variant-numeric: tabular-nums;
}
.dw-small-score small {
  font-size: 11px;
}
.dw-score-rmp {
  background: var(--dw-blue-soft);
  color: var(--dw-blue);
}
.dw-score-sei,
.dw-score-ssle {
  background: var(--dw-green-soft);
  color: var(--dw-green);
}
.dw-syllabus-choice-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--dw-muted);
}
.dw-syllabus-choice-bottom > div {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.dw-feedback-tag {
  display: inline-block;
  font-size: 11px;
  line-height: 18px;
  color: var(--dw-muted);
  background: var(--dw-surface);
  border-radius: 3px;
  padding: 0 5px;
}
.dw-syllabus-meetings {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 14px;
  font-size: 11px;
  color: var(--dw-muted);
  padding-top: 7px;
  margin-top: 8px;
  border-top: 1px solid var(--dw-line);
}
.dw-syllabus-choice-date {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: var(--dw-muted);
}
.dw-document-meta {
  display: flex;
  align-items: center;
  gap: 5px 12px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--dw-muted);
  margin-bottom: 14px;
}
.dw-document-meta > a {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 4px;
}
.dw-highlights {
  border: 1px solid var(--dw-line);
  border-radius: 8px;
  background: var(--dw-surface);
  margin-bottom: 14px;
}
.dw-highlights-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--dw-line);
}
.dw-mini-heading {
  font-size: 12px;
  font-weight: 600;
  color: var(--dw-text);
}
.dw-highlight-tabs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
}
.dw-highlight-tab {
  font-size: 12px !important;
  line-height: 20px;
  padding: 3px 7px;
  min-height: 28px;
  border: 0;
  border-radius: 4px;
  color: var(--dw-muted);
  background: transparent;
}
.dw-highlight-tab[data-state="active"] {
  background: var(--dw-bg);
  color: var(--dw-brand);
  box-shadow: 0 1px 3px light-dark(#14253610, #0002);
}
.dw-highlight-content {
  padding: 10px 12px;
}
.dw-highlight-text {
  max-height: 152px;
  overflow: auto;
  font-size: 12px;
  line-height: 1.75;
  white-space: pre-line;
  overscroll-behavior: contain;
}
.dw-jump {
  margin-top: 5px !important;
  padding-left: 0 !important;
  color: var(--dw-brand) !important;
  min-height: 26px !important;
}
.dw-document-translation {
  margin: 14px 0;
}
.dw-reader {
  background: var(--dw-bg);
}
.dw-unpublished {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--dw-line);
  border-radius: 8px;
  background: var(--dw-surface);
  margin-top: 12px;
}
.dw-unpublished > svg {
  color: var(--dw-muted);
  flex-shrink: 0;
}
.dw-unpublished strong {
  font-size: 13px;
  font-weight: 550;
}
.dw-unpublished p {
  font-size: 12px;
  color: var(--dw-muted);
  line-height: 1.7;
  margin-top: 4px;
}
.dw-unpublished button {
  margin-top: 9px;
}
.dw-local-translation {
  font-size: 13px;
  line-height: 1.75;
}
.dw-local-translation > p {
  white-space: pre-line;
}
.dw-local-translation .dw-translation-copy {
  padding-left: 11px;
  margin-top: 10px;
  border-left: 2px solid color-mix(in srgb, var(--dw-brand) 26%, var(--dw-line));
  color: var(--dw-text);
}
.dw-translation-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 7px;
  margin-top: 7px;
}
.dw-translation-toolbar .dw-text-button {
  min-height: 26px;
  padding: 2px 3px;
  font-size: 11px;
}
.dw-translation-toolbar .dw-icon-button {
  width: 27px;
  min-height: 26px;
  padding: 4px;
}
.dw-provider {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--dw-brand);
  background: var(--dw-brand-soft);
  border: 1px solid color-mix(in srgb, var(--dw-brand) 15%, var(--dw-line));
  font-size: 11px;
  line-height: 18px;
  padding: 1px 7px;
  border-radius: 20px;
}
.dw-translation-settings {
  border: 1px solid var(--dw-line);
  border-radius: 6px;
  background: var(--dw-surface);
  padding: 10px;
  margin-top: 8px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.dw-translation-settings label {
  font-size: 12px;
}
.dw-doc-translate-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--dw-line);
  border-radius: 7px;
  background: var(--dw-bg);
}
.dw-doc-translate-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px 12px;
}
.dw-doc-translate-controls .dw-inline-field label {
  font-size: 11px;
}
.dw-doc-translate-controls .dw-select {
  font-size: 11px !important;
}
.dw-translation-disclaimer {
  font-size: 11px;
  color: var(--dw-muted);
  margin-top: 5px;
}
.dw-save-folders {
  display: grid;
  gap: 10px;
  padding: 5px 0;
}
.dw-was-translated {
  font-size: 11px;
  line-height: 18px;
  color: var(--dw-muted);
  margin-top: 4px;
}
@container details (max-width:760px) {
  .dw-section-grid {
    grid-template-columns: minmax(140px, 0.95fr) minmax(180px, 1.25fr) minmax(
        122px,
        0.85fr
      );
    gap: 12px;
  }
  .dw-section-seats {
    padding-left: 12px;
  }
  .dw-tab-content {
    padding: 18px;
  }
  .dw-header {
    padding: 18px;
  }
  .dw-syllabus-teacher {
    grid-template-columns: minmax(140px, 1fr) auto;
  }
  .dw-small-score {
    padding: 1px 5px;
  }
  .dw-small-score strong {
    font-size: 12px;
  }
}
@container details (max-width:600px) {
  .dw-section-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    padding: 13px;
  }
  .dw-section-left {
    display: grid;
    gap: 10px;
  }
  .dw-section-people {
    margin-top: 0;
  }
  .dw-person-main strong {
    font-size: 13px;
  }
  .dw-section-identity {
    align-items: center;
  }
  .dw-section-expand strong {
    font-size: 14px;
  }
  .dw-section-expand small {
    font-size: 12px;
  }
  .dw-section-meetings {
    gap: 12px;
    padding-left: 0;
  }
  .dw-meeting-strip {
    column-gap: 9px !important;
  }
  .dw-meeting-time {
    flex-basis: auto;
    font-size: 13px !important;
  }
  .dw-meeting-location {
    font-size: 12px;
  }
  .dw-section-seats {
    border-left: 0;
    padding: 10px 0 0;
    border-top: 1px solid var(--dw-line);
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 10px;
  }
  .dw-section-seats [data-section-availability] {
    display: grid !important;
    grid-template-columns: minmax(75px, 0.85fr) minmax(120px, 1.4fr);
    gap: 2px 12px !important;
    align-items: start !important;
  }
  .dw-section-seats [data-section-availability] > div:first-child {
    grid-column: 1;
    grid-row: 1;
  }
  .dw-section-seats [data-section-availability] > div:nth-child(2) {
    grid-column: 2;
    grid-row: 1 / 3;
    padding: 0 !important;
    gap: 8px !important;
  }
  .dw-section-seats [data-section-availability] > div:nth-child(3) {
    grid-column: 1 / -1;
    grid-row: 3;
    font-size: 11px !important;
  }
  .dw-section-seats [data-section-availability] > time {
    grid-column: 1 / -1;
    grid-row: 4;
    margin-top: 0 !important;
  }
  .dw-save-section {
    align-self: start;
  }
  .dw-syllabus-teacher {
    grid-template-columns: 1fr;
    gap: 6px;
  }
  .dw-teacher-scores {
    gap: 5px;
  }
  .dw-small-score {
    flex: 1;
    justify-content: center;
    padding: 2px 6px;
  }
  .dw-small-score strong {
    font-size: 13px;
  }
  .dw-syllabus-filter-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .dw-filter-note {
    margin-left: 0;
    font-size: 11px;
  }
  .dw-filter-heading > .dw-text-button:first-child {
    margin-right: auto;
  }
  .dw-watch-label > span {
    display: grid;
    gap: 1px;
  }
  .dw-main-tabs {
    gap: 15px;
  }
  .dw-main-tab {
    font-size: 13px;
    gap: 5px;
    padding: 0 6px;
  }
  .dw-document-meta > a {
    margin-left: 0;
  }
  .dw-header-meta {
    gap: 7px 10px;
  }
  .dw-title {
    font-size: 19px !important;
  }
  .dw-header-actions {
    margin-left: 0;
  }
  .dw-section-detail {
    padding: 12px;
  }
  .dw-section-facts {
    gap: 8px 18px;
  }
  .dw-doc-translate-controls {
    gap: 7px;
  }
  .dw-doc-translate-row {
    align-items: flex-start;
  }
  .dw-doc-translate-row > .dw-inline {
    width: 100%;
  }
}
@container details (max-width:380px) {
  .dw-small-score { gap: 2px; padding-inline: 4px; }
  .dw-header {
    padding: 15px 13px;
  }
  .dw-tab-content {
    padding: 16px 12px;
  }
  .dw-main-tabs {
    gap: 5px;
    width: 100%;
  }
  .dw-main-tab {
    flex: 1;
    font-size: 12px;
    padding: 0 4px;
    gap: 4px;
  }
  .dw-main-tab svg {
    width: 14px;
    height: 14px;
  }
  .dw-eyebrow {
    font-size: 11px;
  }
  .dw-eyebrow > span:before {
    padding: 0 4px;
  }
  .dw-title {
    font-size: 18px !important;
  }
  .dw-filter-content {
    padding: 10px;
  }
  .dw-filter-line {
    grid-template-columns: 1fr;
    gap: 5px;
  }
  .dw-time-control {
    flex-wrap: wrap;
  }
  .dw-filter-note {
    width: 100%;
    padding: 0 8px 5px;
  }
  .dw-section-seats {
    grid-template-columns: 1fr;
  }
  .dw-save-section {
    justify-self: end;
  }
  .dw-list-heading .dw-inline {
    gap: 5px;
  }
  .dw-list-heading > span {
    font-size: 12px;
  }
  .dw-watch-top {
    align-items: flex-start;
  }
  .dw-identity-facts > span,
  .dw-identity-facts > button {
    font-size: 11px !important;
    min-height: 28px !important;
    padding: 3px 5px !important;
  }
  .dw-identity-facts code {
    font-size: 11px !important;
  }
  .dw-syllabus-choice {
    padding: 9px;
  }
  .dw-syllabus-choice-top {
    align-items: flex-start;
  }
  .dw-syllabus-radio {
    gap: 5px;
  }
  .dw-syllabus-radio > span {
    width: 100%;
    margin-left: 19px;
  }
  .dw-highlights-top {
    gap: 5px;
    padding: 7px 10px;
  }
  .dw-highlight-tabs {
    gap: 0;
  }
  .dw-highlight-tab {
    font-size: 11px !important;
    padding: 3px 6px;
  }
  .dw-person-main strong {
    font-size: 12px;
  }
}
@media (max-width: 600px) {
  .dw-workspace {
    border-radius: 10px;
  }
}
@media (pointer: coarse) {
  .waho-detail .dw-button,
  .waho-detail .dw-text-button,
  .waho-detail .dw-icon-button,
  .waho-detail .dw-select,
  .waho-detail .dw-choice,
  .waho-detail .dw-option,
  .waho-detail .dw-highlight-tab {
    min-height: 44px !important;
  }
  .waho-detail .dw-icon-button {
    min-width: 44px !important;
  }
  .waho-detail .dw-section-expand {
    min-height: 44px;
  }
  .dw-row-check {
    min-width: 40px;
    min-height: 44px;
  }
  .dw-watch-label {
    min-height: 44px;
  }
  .dw-check {
    min-height: 36px;
  }
  .dw-day-choice {
    min-width: 40px;
  }
  .dw-seat-watch button {
    min-height: 44px !important;
  }
  .dw-time-control .dw-select {
    font-size: 16px !important;
  }

  .dw-syllabus-radio {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .waho-detail * {
    scroll-behavior: auto !important;
    animation-duration: 0.001ms !important;
    transition-duration: 0.001ms !important;
  }
}

.waho-eval {
  color-scheme: light dark;
  --we-bg: light-dark(#ffffff, #191d22);
  --we-soft: light-dark(#f5f7f8, #20262d);
  --we-text: light-dark(#202c37, #e8edf3);
  --we-muted: light-dark(#64717e, #a7b3c0);
  --we-border: light-dark(#e0e6eb, #35404c);
  --we-blue: light-dark(#315e8c, #98bde2);
  --we-blue-soft: light-dark(#edf3f9, #253746);
  --we-green: light-dark(#297460, #80c9ae);
  --we-green-soft: light-dark(#eef7f3, #203b32);
  --we-amber: light-dark(#8b642a, #e7bb75);
  --we-amber-soft: light-dark(#fcf5e8, #3c3224);
  --we-brand: light-dark(#a43e50, #e7a0ae);
  --we-shadow: light-dark(#1427370d, #00000038);
  --we-surface-hover: light-dark(#f0f3f6, #29323c);
  font-family:
    Inter,
    -apple-system,
    BlinkMacSystemFont,
    "Segoe UI",
    "Noto Sans SC",
    "PingFang SC",
    "Microsoft YaHei",
    sans-serif;
  color: var(--we-text);
  font-size: 0.875rem;
  font-weight: 400;
  line-height: 1.5;
  text-align: left;
  -webkit-text-size-adjust: 100%;
  box-sizing: border-box;
}
.waho-eval *,
.waho-eval *::before,
.waho-eval *::after {
  box-sizing: border-box;
}
.waho-eval h2,
.waho-eval h3,
.waho-eval h4,
.waho-eval p {
  margin: 0;
}
.waho-eval button,
.waho-eval input {
  font: inherit;
  touch-action: manipulation;
}
.waho-eval button:not(:disabled),
.waho-eval summary {
  cursor: pointer;
}
.waho-eval button:focus-visible,
.waho-eval a:focus-visible,
.waho-eval summary:focus-visible {
  outline: 2px solid var(--we-blue);
  outline-offset: 3px;
}
.waho-eval button:disabled {
  opacity: 0.55;
  cursor: wait;
}
.waho-eval svg {
  flex-shrink: 0;
}
.waho-eval strong {
  font-weight: 600;
}
.waho-eval small {
  font-size: 0.75rem;
}
.waho-eval .we-button {
  min-height: 32px;
  height: auto;
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 0.8125rem;
  gap: 6px;
  background: var(--we-bg);
  border: 1px solid var(--we-border);
  color: var(--we-text);
  box-shadow: none;
  white-space: normal;
}
.waho-eval .we-button:hover {
  background: var(--we-soft);
  border-color: var(--we-muted);
}
.waho-eval .we-text-button {
  height: auto;
  min-height: 32px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--we-blue);
  font-size: 0.75rem;
  font-weight: 500;
  gap: 5px;
  padding: 4px 5px;
  white-space: normal;
  text-align: left;
}
.waho-eval .we-text-button:hover {
  background: var(--we-blue-soft);
}
.waho-eval .we-inline-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--we-blue);
  text-decoration: none;
  font-size: 0.75rem;
}
.waho-eval .we-inline-link:hover {
  text-decoration: underline;
}
.waho-eval .we-icon-button {
  width: 32px;
  height: 32px;
  padding: 6px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--we-muted);
}
.waho-eval .we-icon-button[aria-pressed="true"] {
  color: var(--we-brand);
  background: var(--we-soft);
}
.waho-eval .we-icon-button[aria-pressed="true"] svg {
  fill: currentColor;
  fill-opacity: 0.13;
}
.waho-eval.we-shell {
  max-width: 1024px;
  margin: auto;
  border: 1px solid var(--we-border);
  border-radius: 12px;
  background: var(--we-bg);
  box-shadow: 0 3px 16px var(--we-shadow);
  min-width: 0;
}
.waho-eval .we-course-header {
  padding: 22px 26px 13px;
}
.waho-eval .we-course-eyebrow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--we-muted);
  font-size: 0.75rem;
  margin-bottom: 6px;
}
.waho-eval .we-course-eyebrow strong {
  color: var(--we-brand);
  font-weight: 650;
  letter-spacing: 0.025em;
}
.waho-eval .we-course-eyebrow > span {
  border-left: 1px solid var(--we-border);
  padding-left: 8px;
}
.waho-eval .we-course-eyebrow small {
  margin-left: auto;
  background: var(--we-soft);
  padding: 1px 7px;
  border-radius: 4px;
  font-size: 0.6875rem;
}
.waho-eval .we-course-title {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 14px;
}
.waho-eval .we-course-title h2 {
  font-size: 1.25rem;
  line-height: 1.4;
  letter-spacing: -0.02em;
  font-weight: 600;
  min-width: 0;
  overflow-wrap: anywhere;
}
.waho-eval .we-course-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 7px;
  color: var(--we-muted);
  font-size: 0.75rem;
}
.waho-eval .we-main-nav {
  display: flex;
  gap: 23px;
  padding: 0 26px;
  border-bottom: 1px solid var(--we-border);
  min-width: 0;
}
.waho-eval .we-main-nav > button {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 43px;
  padding: 8px 0 10px;
  background: transparent;
  border: 0;
  color: var(--we-muted);
  font-size: 0.8125rem;
  white-space: nowrap;
}
.waho-eval .we-main-nav > button[data-state="active"] {
  color: var(--we-text);
  font-weight: 600;
}
.waho-eval .we-main-nav > button[data-state="active"]::after {
  content: "";
  position: absolute;
  bottom: -1px;
  left: 0;
  right: 0;
  height: 2px;
  background: var(--we-brand);
  border-radius: 2px 2px 0 0;
}
.waho-eval .we-main-content:focus-visible,
.waho-eval .we-source-content:focus-visible {
  outline: 2px solid var(--we-blue);
  outline-offset: -2px;
}
.waho-eval.we-panel {
  padding: 20px 26px 16px;
  background: var(--we-bg);
  border-radius: 0 0 12px 12px;
  min-width: 0;
}
.waho-eval .we-source-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  max-width: 540px;
  margin-bottom: 18px;
}
.waho-eval .we-source {
  --source: var(--we-blue);
  --source-soft: var(--we-blue-soft);
  display: flex;
  align-items: center;
  gap: 10px;
  border: 1px solid var(--we-border);
  background: var(--we-bg);
  padding: 9px 12px;
  min-height: 56px;
  border-radius: 7px;
  text-align: left;
  color: var(--we-muted);
  min-width: 0;
  transition:
    background 0.12s,
    border-color 0.12s;
}
.waho-eval .we-source-official {
  --source: var(--we-green);
  --source-soft: var(--we-green-soft);
}
.waho-eval .we-source[data-state="active"] {
  background: var(--source-soft);
  border-color: color-mix(in srgb, var(--source) 40%, var(--we-border));
  color: var(--we-text);
}
.waho-eval .we-source:hover {
  background: var(--source-soft);
}
.waho-eval .we-source-icon {
  display: flex;
  align-items: center;
  color: var(--source);
}
.waho-eval .we-source > span:nth-child(2) {
  min-width: 0;
}
.waho-eval .we-source strong {
  font-size: 0.8125rem;
  display: block;
  line-height: 1.45;
}
.waho-eval .we-source small {
  display: block;
  font-size: 0.6875rem;
  line-height: 1.5;
  color: var(--we-muted);
}
.waho-eval .we-source-indicator {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  margin-left: auto;
  background: transparent;
  flex-shrink: 0;
}
.waho-eval .we-source[data-state="active"] .we-source-indicator {
  background: var(--source);
}
.waho-eval .we-context-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 14px;
  font-size: 0.75rem;
  color: var(--we-muted);
  margin-bottom: 12px;
}
.waho-eval .we-context-line strong {
  color: var(--we-text);
}
.waho-eval .we-dot {
  margin: 0 7px;
  color: var(--we-muted);
}
.waho-eval .we-count-scope {
  font-size: 0.6875rem;
}
.waho-eval .we-count-scope > span {
  color: var(--we-amber);
}
.waho-eval .we-toolbar {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}
.waho-eval .we-field {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.waho-eval .we-field > label {
  font-size: 0.75rem;
  color: var(--we-muted);
  white-space: nowrap;
  flex-shrink: 0;
}
.waho-eval .we-field-professor {
  flex: 1;
  max-width: 440px;
  min-width: 200px;
}
.waho-eval .we-select {
  height: auto;
  min-height: 32px;
  min-width: 0;
  max-width: 100%;
  width: auto;
  gap: 8px;
  padding: 5px 9px;
  border-radius: 6px;
  border: 1px solid var(--we-border);
  background: var(--we-bg);
  color: var(--we-text);
  font-size: 0.8125rem;
  box-shadow: none;
  justify-content: space-between;
  flex-shrink: 1;
  white-space: normal;
}
.waho-eval .we-field-professor .we-select {
  flex: 1;
}
.waho-eval .we-select [data-slot="select-value"] {
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  text-align: left;
  overflow-wrap: anywhere;
  line-height: 1.45;
}
.waho-eval.we-select-popup {
  border: 1px solid var(--we-border);
  border-radius: 8px;
  background: var(--we-bg);
  color: var(--we-text);
  box-shadow: 0 8px 24px var(--we-shadow);
  max-width: min(420px, calc(100vw - 24px));
  z-index: 8600;
}
.waho-eval .we-select-option {
  min-height: 34px;
  font-size: 0.8125rem;
  white-space: normal;
  line-height: 1.5;
  padding: 6px 30px 6px 10px;
  border-radius: 4px;
  overflow-wrap: anywhere;
}
.waho-eval .we-select-option[data-highlighted] {
  background: var(--we-soft);
  color: var(--we-text);
  outline: 2px solid var(--we-blue);
  outline-offset: -2px;
}
.waho-eval .we-select-option[data-state="checked"] {
  color: var(--we-blue);
  font-weight: 500;
}
.waho-eval .we-professor-summary,
.waho-eval .we-official-summary {
  background: var(--we-soft);
  border: 1px solid var(--we-border);
  border-radius: 8px;
  padding: 16px 18px;
}
.waho-eval .we-official-summary {
  background: var(--we-green-soft);
  border-color: color-mix(in srgb, var(--we-green) 15%, var(--we-border));
}
.waho-eval .we-summary-unconfirmed {
  border-color: color-mix(in srgb, var(--we-amber) 35%, var(--we-border));
}
.waho-eval .we-professor-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.waho-eval .we-person {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.waho-eval .we-person > div {
  min-width: 0;
}
.waho-eval .we-person h3 {
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.waho-eval .we-person p {
  font-size: 0.6875rem;
  color: var(--we-muted);
  margin-top: 3px;
}
.waho-eval .we-avatar {
  width: 32px;
  height: 32px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--we-blue-soft);
  color: var(--we-blue);
  font-size: 0.8125rem;
  font-weight: 600;
  flex-shrink: 0;
  border: 1px solid color-mix(in srgb, var(--we-blue) 14%, var(--we-border));
}
.waho-eval .we-summary-scope {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 0.6875rem;
  color: var(--we-muted);
  margin-bottom: 10px;
}
.waho-eval .we-status-pending {
  font-size: 0.6875rem;
  background: var(--we-amber-soft);
  color: var(--we-amber);
  border-radius: 4px;
  padding: 1px 5px;
}
.waho-eval .we-stat-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(5rem, 100%), 1fr));
  gap: 18px;
}
.waho-eval .we-stat {
  min-width: 0;
}
.waho-eval .we-stat + .we-stat {
  border-left: 0;
  padding-left: 0;
}
.waho-eval .we-stat-label {
  font-size: 0.75rem;
  color: var(--we-muted);
  display: flex;
  align-items: center;
  gap: 5px;
}
.waho-eval .we-stat-blue .we-stat-label svg {
  color: var(--we-blue);
}
.waho-eval .we-stat-amber .we-stat-label svg {
  color: var(--we-amber);
}
.waho-eval .we-stat-green .we-stat-label svg {
  color: var(--we-green);
}
.waho-eval .we-stat-number {
  font-size: 1.625rem;
  line-height: 1.2;
  letter-spacing: -0.025em;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  margin-top: 6px;
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 5px;
}
.waho-eval .we-stat-number > span {
  font-size: 0.75rem;
  font-weight: 400;
  color: var(--we-muted);
  letter-spacing: 0;
}
.waho-eval .we-stat-detail {
  font-size: 0.6875rem;
  color: var(--we-muted);
  line-height: 1.5;
  display: block;
  margin-top: 4px;
  overflow-wrap: anywhere;
}
.waho-eval .we-sample-note {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  color: var(--we-muted);
  font-size: 0.75rem;
  line-height: 1.6;
  margin-top: 11px;
}
.waho-eval .we-sample-note svg {
  margin-top: 2px;
}
.waho-eval .we-note-amber {
  color: var(--we-amber);
}
.waho-eval .we-feedback-row {
  display: flex;
  align-items: baseline;
  gap: 8px 12px;
  flex-wrap: wrap;
  margin: 13px 0 20px;
}
.waho-eval .we-feedback-row > span {
  font-size: 0.6875rem;
  color: var(--we-muted);
}
.waho-eval .we-feedback-row > div {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.waho-eval .we-tag {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: var(--we-soft);
  color: var(--we-text);
  padding: 3px 7px;
  border-radius: 4px;
  font-size: 0.75rem;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.waho-eval .we-tag b {
  font-size: 0.6875rem;
  color: var(--we-muted);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}
.waho-eval .we-reviews-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid var(--we-border);
  padding-bottom: 11px;
  margin-top: 20px;
}
.waho-eval .we-reviews-heading h3 {
  display: flex;
  gap: 7px;
  align-items: center;
  font-size: 0.875rem;
  font-weight: 600;
}
.waho-eval .we-reviews-heading h3 span {
  font-size: 0.6875rem;
  font-weight: 500;
  border-radius: 4px;
  background: var(--we-soft);
  color: var(--we-muted);
  padding: 0 5px;
}
.waho-eval .we-reviews-heading small {
  font-size: 0.6875rem;
  color: var(--we-muted);
}
.waho-eval .we-list-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding: 14px 0;
  font-size: 0.75rem;
  color: var(--we-muted);
}
.waho-eval .we-list-footer small {
  display: block;
  font-size: 0.6875rem;
  margin-top: 2px;
}
.waho-eval .we-data-footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 5px 10px;
  font-size: 0.6875rem;
  color: var(--we-muted);
  padding-top: 10px;
  border-top: 1px solid var(--we-border);
}
.waho-eval .we-profile-detail {
  padding: 14px 17px;
  border-left: 2px solid var(--we-blue);
  margin: 12px 0 16px;
  background: var(--we-blue-soft);
  border-radius: 0 6px 6px 0;
}
.waho-eval .we-section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.waho-eval .we-section-heading h3,
.waho-eval .we-section-heading h4 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.875rem;
  font-weight: 600;
}
.waho-eval .we-section-heading > span {
  font-size: 0.6875rem;
  color: var(--we-muted);
}
.waho-eval .we-profile-note {
  font-size: 0.75rem;
  line-height: 1.6;
  color: var(--we-muted);
  margin-bottom: 9px;
}
.waho-eval .we-profile-metrics {
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  font-size: 0.75rem;
  margin-bottom: 8px;
}
.waho-eval .we-profile-metrics strong {
  font-size: 1rem;
  margin-left: 4px;
}
.waho-eval .we-available-profiles > h3 {
  font-size: 0.875rem;
  font-weight: 500;
  margin: 0 0 8px;
}
.waho-eval .we-profile-course-label {
  font-size: 0.6875rem;
  color: var(--we-muted);
  margin: 12px 0 5px;
}
.waho-eval .we-profile-courses {
  display: grid;
  gap: 1px;
}
.waho-eval .we-profile-courses > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 65px 105px;
  gap: 10px;
  padding: 7px 0;
  border-top: 1px solid var(--we-border);
  font-size: 0.75rem;
}
.waho-eval .we-profile-courses span {
  color: var(--we-muted);
  font-variant-numeric: tabular-nums;
}
.waho-eval .we-survey-badge {
  color: var(--we-green);
  background: var(--we-bg);
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 0.6875rem;
  font-weight: 600;
}
.waho-eval .we-trend {
  margin-top: 24px;
  min-width: 0;
}
.waho-eval .we-trend-chart {
  display: block;
  max-width: 100%;
  overflow: visible;
  margin-top: 12px;
}
.waho-eval .we-chart-grid {
  stroke: var(--we-border);
  stroke-width: 1;
}
.waho-eval .we-chart-axis {
  fill: var(--we-muted);
  font-size: 0.6875rem;
}
.waho-eval .we-chart-line {
  stroke: var(--we-green);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.waho-eval .we-chart-guide {
  stroke: var(--we-border);
  stroke-width: 1;
  stroke-dasharray: 3 4;
}
.waho-eval .we-chart-dot {
  fill: var(--we-green);
  stroke: var(--we-bg);
  stroke-width: 2;
}
.waho-eval .we-chart-value {
  fill: var(--we-text);
  font-size: 0.75rem;
  font-weight: 500;
}
.waho-eval .we-term-buttons {
  display: grid;
  gap: 5px;
  margin-top: -4px;
}
.waho-eval .we-term-buttons button {
  font-size: 0.75rem;
  border: 0;
  padding: 5px 3px;
  min-height: 42px;
  border-radius: 4px;
  background: transparent;
  color: var(--we-muted);
}
.waho-eval .we-term-buttons button[aria-pressed="true"] {
  background: var(--we-green-soft);
  color: var(--we-green);
  font-weight: 500;
}
.waho-eval .we-term-buttons small {
  display: block;
  font-size: 0.6875rem;
  color: var(--we-muted);
  margin-top: 2px;
}
.waho-eval .we-term-detail {
  display: flex;
  gap: 6px 15px;
  flex-wrap: wrap;
  margin-top: 12px;
  background: var(--we-soft);
  padding: 9px 11px;
  border-radius: 5px;
  font-size: 0.75rem;
}
.waho-eval .we-term-detail > span {
  color: var(--we-muted);
}
.waho-eval .we-term-table {
  margin: 8px 0 18px;
}
.waho-eval .we-term-table summary,
.waho-eval .we-method summary {
  display: flex;
  align-items: center;
  gap: 5px;
  list-style: none;
  min-height: 32px;
  width: fit-content;
  color: var(--we-muted);
  font-size: 0.75rem;
  padding: 3px 0;
}
.waho-eval summary::-webkit-details-marker {
  display: none;
}
.waho-eval details[open] > summary > svg:last-child {
  transform: rotate(180deg);
}
.waho-eval .we-term-table table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.75rem;
  margin-top: 8px;
  font-variant-numeric: tabular-nums;
}
.waho-eval .we-term-table th {
  font-size: 0.6875rem;
  font-weight: 500;
  color: var(--we-muted);
  background: var(--we-soft);
  text-align: right;
}
.waho-eval .we-term-table td {
  border-bottom: 1px solid var(--we-border);
  text-align: right;
}
.waho-eval .we-term-table th,
.waho-eval .we-term-table td {
  padding: 8px 9px;
}
.waho-eval .we-term-table th:first-child,
.waho-eval .we-term-table td:first-child {
  text-align: left;
}
.waho-eval .we-method {
  border-top: 1px solid var(--we-border);
  padding: 9px 0;
}
.waho-eval .we-method > div {
  padding: 8px 0 6px;
  font-size: 0.75rem;
  line-height: 1.7;
  color: var(--we-muted);
  display: grid;
  gap: 6px;
}
.waho-eval .we-empty {
  padding: 28px 10px;
  display: flex;
  align-items: center;
  flex-direction: column;
  text-align: center;
  gap: 9px;
  color: var(--we-muted);
}
.waho-eval .we-empty h3 {
  font-size: 0.875rem;
  color: var(--we-text);
  font-weight: 500;
}
.waho-eval .we-empty p {
  font-size: 0.75rem;
  line-height: 1.6;
  max-width: 450px;
}
.waho-eval .we-error {
  font-size: 0.75rem;
  color: var(--we-brand);
  margin-bottom: 14px;
}
.waho-eval .we-quiet {
  font-size: 0.75rem;
  color: var(--we-muted);
  line-height: 1.65;
}
.waho-eval .we-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.waho-eval .we-section-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
  flex-wrap: wrap;
  text-align: left;
  padding: 12px 14px;
  border: 1px solid var(--we-border);
  border-radius: 7px;
  background: var(--we-bg);
  color: var(--we-text);
  font-size: 0.8125rem;
}
.waho-eval .we-section-option[aria-pressed="true"] {
  background: var(--we-green-soft);
  border-color: var(--we-green);
}
.waho-eval .we-section-option small {
  display: block;
  color: var(--we-muted);
  font-size: 0.6875rem;
  margin-top: 3px;
}
.waho-eval .we-week-strip {
  display: flex;
  border: 1px solid var(--we-border);
  border-radius: 4px;
  overflow: hidden;
  flex-shrink: 0;
}
.waho-eval .we-week-strip span {
  padding: 3px 6px;
  font-size: 0.6875rem;
  color: var(--we-muted);
  background: var(--we-bg);
}
.waho-eval .we-week-strip span + span {
  border-left: 1px solid var(--we-border);
}
.waho-eval .we-week-strip .we-week-active {
  background: var(--we-green);
  color: var(--we-bg);
}
@media (max-width: 600px) {
  .waho-eval.we-shell {
    border-radius: 0;
    border: 0;
    box-shadow: none;
  }
  .waho-eval .we-course-header {
    padding: 18px 16px 11px;
  }
  .waho-eval .we-course-title h2 {
    font-size: 1.125rem;
    line-height: 1.45;
  }
  .waho-eval .we-course-eyebrow {
    gap: 6px;
    font-size: 0.6875rem;
  }
  .waho-eval .we-course-eyebrow > span {
    padding-left: 6px;
  }
  .waho-eval .we-course-eyebrow small {
    margin-left: 0;
  }
  .waho-eval .we-main-nav {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
    padding: 0 16px;
  }
  .waho-eval .we-main-nav > button {
    min-width: 0;
    font-size: 0.8125rem;
    gap: 4px;
    white-space: normal;
    overflow-wrap: anywhere;
    flex-wrap: wrap;
  }
  .waho-eval.we-panel {
    padding: 16px;
    border-radius: 0;
  }
  .waho-eval .we-source-list {
    gap: 7px;
    margin-bottom: 15px;
  }
  .waho-eval .we-source {
    gap: 7px;
    padding: 8px 9px;
    min-height: 56px;
  }
  .waho-eval .we-source small {
    font-size: 0.6875rem;
    line-height: 1.5;
  }
  .waho-eval .we-source-indicator {
    display: none;
  }
  .waho-eval .we-toolbar {
    gap: 9px 12px;
    align-items: flex-start;
  }
  .waho-eval .we-field {
    gap: 6px;
  }
  .waho-eval .we-field-professor {
    width: 100%;
    max-width: none;
    flex-basis: 100%;
    min-width: 0;
  }
  .waho-eval .we-select {
    font-size: 0.8125rem;
    min-height: 34px;
  }
  .waho-eval .we-professor-summary,
  .waho-eval .we-official-summary {
    padding: 13px 12px;
  }
  .waho-eval .we-professor-heading {
    gap: 7px;
    margin-bottom: 8px;
    align-items: flex-start;
  }
  .waho-eval .we-person {
    flex: 1;
    min-width: 160px;
  }
  .waho-eval .we-professor-heading > .we-text-button {
    margin-left: 36px;
    padding: 2px 5px;
    min-height: 28px;
  }
  .waho-eval .we-stat-strip {
    gap: 9px;
  }
  .waho-eval .we-stat + .we-stat {
    padding-left: 0;
  }
  .waho-eval .we-stat-number {
    font-size: 1.4375rem;
    gap: 4px;
  }
  .waho-eval .we-stat-number > span {
    font-size: 0.6875rem;
  }
  .waho-eval .we-stat-label {
    font-size: 0.6875rem;
    gap: 4px;
    flex-wrap: wrap;
  }
  .waho-eval .we-stat-label svg {
    width: 13px;
    height: 13px;
  }
  .waho-eval .we-stat-detail {
    font-size: 0.6875rem;
  }
  .waho-eval .we-summary-scope {
    margin-bottom: 9px;
  }
  .waho-eval .we-feedback-row {
    margin-bottom: 17px;
    gap: 6px;
  }
  .waho-eval .we-profile-detail {
    padding: 12px;
  }
  .waho-eval .we-profile-courses > div {
    grid-template-columns: minmax(0, 1fr) 45px 88px;
    gap: 6px;
  }
  .waho-eval .we-trend {
    margin-top: 20px;
  }
}
@media (pointer: coarse) {
  .waho-eval .we-button,
  .waho-eval .we-text-button,
  .waho-eval .we-select,
  .waho-eval .we-select-option,
  .waho-eval .we-main-nav > button,
  .waho-eval .we-term-buttons button,
  .waho-eval .we-icon-button,
  .waho-eval .we-method summary,
  .waho-eval .we-term-table summary {
    min-height: 44px;
  }
  .waho-eval .we-icon-button {
    min-width: 44px;
  }
  .waho-eval .we-professor-heading > .we-text-button {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .waho-eval * {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
}
.we-review {
  min-width: 0;
  padding: 22px 0;
  border-bottom: 1px solid var(--we-border);
  color: var(--we-text);
}
.we-review:last-child {
  border-bottom: 0;
}
.we-review-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 9px 16px;
  margin-bottom: 11px;
}
.we-review-date {
  font-size: 0.75rem;
  line-height: 1.25rem;
  color: var(--we-muted);
  font-variant-numeric: tabular-nums;
}
.we-review-scores {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.we-review-score {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 7px;
  border-radius: 5px;
  font-size: 0.75rem;
  line-height: 1.125rem;
  color: var(--we-blue);
  background: var(--we-blue-soft);
  white-space: nowrap;
}
.we-review-score[data-kind="difficulty"] {
  color: var(--we-amber);
  background: var(--we-soft);
}
.we-review-score strong {
  font-size: 0.8125rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
.we-review-score small {
  font-size: 0.6875rem;
  color: var(--we-muted);
}
.we-review-body {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.8;
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.we-review-reading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px 12px;
  margin-top: 5px;
}
.we-review-reading:empty {
  display: none;
}
.we-review .we-review-link {
  display: inline-flex;
  gap: 5px;
  min-height: 28px;
  height: auto;
  padding: 3px 0;
  border: 0;
  border-radius: 3px;
  color: var(--we-blue);
  background: transparent;
  font-size: 0.75rem;
  line-height: 1.25rem;
  font-weight: 500;
  box-shadow: none;
  white-space: normal;
  text-align: left;
}
.we-review .we-review-link:hover {
  color: var(--we-text);
  text-decoration: underline;
  text-underline-offset: 3px;
  background: transparent;
}
.we-review .we-review-link:focus-visible {
  outline: 2px solid var(--we-blue);
  outline-offset: 3px;
}
.we-review .we-review-link:disabled {
  cursor: wait;
  opacity: 0.65;
}
.we-review-language {
  font-size: 0.6875rem;
  line-height: 1.25rem;
  color: var(--we-muted);
}
.we-review-error {
  flex-basis: 100%;
  color: var(--we-amber);
  font-size: 0.75rem;
  line-height: 1.125rem;
}
.we-review-tagline {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-top: 11px;
}
.we-review-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.we-review-tags li {
  padding: 3px 7px;
  border-radius: 4px;
  color: var(--we-muted);
  background: var(--we-soft);
  font-size: 0.6875rem;
  line-height: 1.0625rem;
  overflow-wrap: anywhere;
}
.we-review .we-review-tag-toggle {
  min-height: 23px;
  padding: 1px 3px;
  line-height: 1.25rem;
}
.we-review-footer {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 16px;
  margin-top: 8px;
}
.we-review-details {
  flex: 1 1 220px;
  min-width: 0;
}
.we-review-details > summary,
.we-review-reply > summary {
  display: flex;
  align-items: center;
  gap: 5px;
  width: fit-content;
  min-height: 30px;
  color: var(--we-muted);
  cursor: pointer;
  font-size: 0.75rem;
  line-height: 1.25rem;
  list-style: none;
  border-radius: 3px;
}
.we-review-details > summary::-webkit-details-marker,
.we-review-reply > summary::-webkit-details-marker {
  display: none;
}
.we-review-details > summary:hover,
.we-review-reply > summary:hover {
  color: var(--we-text);
}
.we-review-details > summary:focus-visible,
.we-review-reply > summary:focus-visible {
  outline: 2px solid var(--we-blue);
  outline-offset: 3px;
}
.we-review-chevron {
  flex: none;
  transition: transform 120ms ease;
}
.we-review-details[open] > summary .we-review-chevron,
.we-review-reply[open] > summary .we-review-chevron {
  transform: rotate(90deg);
}
.we-review-facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px 18px;
  padding: 12px 0 4px;
  margin: 0;
}
.we-review-facts dt {
  margin-bottom: 3px;
  color: var(--we-muted);
  font-size: 0.6875rem;
  line-height: 1.0625rem;
}
.we-review-facts dd {
  margin: 0;
  color: var(--we-text);
  font-size: 0.75rem;
  line-height: 1.125rem;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.we-review-feedback {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 11px;
  min-height: 30px;
  color: var(--we-muted);
  font-size: 0.6875rem;
  line-height: 1.125rem;
  font-variant-numeric: tabular-nums;
}
.we-review-feedback > span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.we-review-feedback-label {
  color: var(--we-muted);
}
.we-review-reply {
  margin-top: 3px;
}
.we-review-reply blockquote {
  margin: 7px 0 0 6px;
  padding: 1px 0 1px 14px;
  border-left: 2px solid var(--we-border);
}
.we-review-reply blockquote time {
  display: block;
  color: var(--we-muted);
  font-size: 0.6875rem;
  line-height: 1.125rem;
  margin-bottom: 5px;
}
.we-review-reply blockquote p {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.75;
  white-space: pre-line;
  overflow-wrap: anywhere;
}
@media (max-width: 560px) {
  .we-review {
    padding: 20px 0;
  }
  .we-review-header {
    align-items: flex-start;
    gap: 7px 10px;
  }
  .we-review-scores {
    gap: 5px;
  }
  .we-review-score {
    padding: 3px 6px;
    gap: 4px;
  }
  .we-review-body {
    font-size: 0.9375rem;
    line-height: 1.7;
  }
  .we-review-reading {
    gap: 2px 14px;
  }
  .we-review .we-review-link {
    min-height: 36px;
  }
  .we-review .we-review-tag-toggle {
    min-height: 28px;
  }
  .we-review-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px 14px;
  }
  .we-review-details > summary,
  .we-review-reply > summary {
    min-height: 36px;
  }
  .we-review-feedback {
    min-height: 36px;
    gap: 9px;
    margin-left: auto;
  }
  .we-review-footer {
    gap: 0 10px;
  }
  .we-review-details {
    flex-basis: 190px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .we-review-chevron {
    transition: none;
  }
}

@media (pointer: coarse) {
  .waho-eval .we-review-link,
  .waho-eval .we-review-tag-toggle,
  .waho-eval .we-review-details > summary,
  .waho-eval .we-review-reply > summary {
    min-height: 44px;
  }
  .waho-eval .we-review-tag-toggle {
    min-width: 44px;
  }
}

/* V2: visible teacher comparison and first-level review context. */
.waho-eval .we-overview-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 18px;
  flex-wrap: wrap;
  margin: 18px 0 10px;
}
.waho-eval .we-overview-heading h3 {
  font-size: 0.875rem;
  line-height: 1.6;
  font-weight: 600;
}
.waho-eval .we-teacher-matrix {
  border: 1px solid var(--we-border);
  border-radius: 7px;
  overflow: hidden;
  min-width: 0;
}
.waho-eval .we-teacher-row {
  display: grid;
  grid-template-columns: minmax(160px, 1.1fr) minmax(220px, 1.35fr) minmax(
      74px,
      0.4fr
    );
  align-items: center;
  gap: 12px 18px;
  width: 100%;
  min-width: 0;
  padding: 12px 13px;
  border: 0;
  border-bottom: 1px solid var(--we-border);
  border-left: 2px solid transparent;
  border-radius: 0;
  background: var(--we-bg);
  color: var(--we-text);
  text-align: left;
  line-height: 1.5;
  transition: background 120ms ease;
}
.waho-eval .we-teacher-row:last-child {
  border-bottom: 0;
}
.waho-eval .we-teacher-row:hover {
  background: var(--we-soft);
}
.waho-eval .we-teacher-row[aria-pressed="true"] {
  background: var(--we-blue-soft);
  border-left-color: var(--we-brand);
}
.waho-eval .we-teacher-row-official[aria-pressed="true"] {
  background: var(--we-green-soft);
}
.waho-eval .we-teacher-row:focus-visible {
  outline-offset: -3px;
}
.waho-eval .we-overview-person {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.waho-eval .we-overview-person > span:last-child {
  min-width: 0;
}
.waho-eval .we-overview-person strong {
  display: block;
  font-size: 0.8125rem;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.waho-eval .we-overview-person small {
  display: block;
  font-size: 0.6875rem;
  line-height: 1.5;
  color: var(--we-muted);
  margin-top: 3px;
  overflow-wrap: anywhere;
}
.waho-eval .we-overview-person .we-overview-unconfirmed {
  color: var(--we-amber);
}
.waho-eval .we-overview-rmp-scores,
.waho-eval .we-overview-official-scores {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  min-width: 0;
}
.waho-eval .we-mini-rating,
.waho-eval .we-mini-official {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  color: var(--we-blue);
}
.waho-eval .we-mini-rating-amber {
  color: var(--we-amber);
}
.waho-eval .we-mini-official {
  color: var(--we-green);
}
.waho-eval .we-mini-official-sei {
  color: var(--we-blue);
}
.waho-eval .we-mini-rating-heading {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.waho-eval .we-mini-rating-heading > span {
  font-size: 0.6875rem;
  color: var(--we-muted);
  margin-right: auto;
  overflow-wrap: anywhere;
}
.waho-eval .we-mini-rating-heading strong {
  font-size: 0.9375rem;
  line-height: 1.3;
  font-weight: 600;
}
.waho-eval .we-mini-rating-heading small {
  font-size: 0.6875rem;
  color: var(--we-muted);
  white-space: nowrap;
}
.waho-eval .we-mini-rating > small,
.waho-eval .we-mini-official > small {
  font-size: 0.6875rem;
  line-height: 1.4;
  color: var(--we-muted);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.waho-eval .we-mini-scale {
  position: relative;
  display: block;
  height: 5px;
  min-height: 5px;
  background: var(--we-border);
  border-radius: 2px;
  margin: 3px 0;
  overflow: hidden;
}
.waho-eval .we-mini-scale > span {
  display: block;
  height: 100%;
  background: currentColor;
  border-radius: 2px;
}
.waho-eval .we-mini-scale::after {
  content: "";
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    to right,
    transparent 0,
    transparent calc(20% - 1px),
    var(--we-bg) calc(20% - 1px),
    var(--we-bg) 20%
  );
}
.waho-eval .we-mini-missing {
  display: flex;
  align-items: center;
  min-height: 13px;
  font-size: 0.6875rem;
  color: var(--we-muted);
}
.waho-eval .we-mini-sparkline {
  display: block;
  width: 100%;
  height: 28px;
  max-width: 140px;
  overflow: visible;
}
.waho-eval .we-mini-sparkline polyline {
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.waho-eval .we-mini-sparkline circle {
  fill: currentColor;
}
.waho-eval .we-mini-chart-baseline {
  stroke: var(--we-border);
  stroke-width: 1;
}
.waho-eval .we-overview-action {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  color: var(--we-muted);
  font-size: 0.6875rem;
}
.waho-eval .we-overview-action > strong {
  font-size: 0.75rem;
  color: var(--we-text);
  font-weight: 500;
  overflow-wrap: anywhere;
}
.waho-eval .we-overview-action > span {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  overflow-wrap: anywhere;
}
.waho-eval .we-teacher-row-official .we-overview-action {
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}
.waho-eval .we-overview-caption {
  font-size: 0.6875rem;
  color: var(--we-muted);
  margin-top: 7px;
  line-height: 1.6;
}
.waho-eval .we-selected-summary {
  padding: 16px 0 0;
  margin-top: 18px;
  border-top: 1px solid var(--we-border);
}
.waho-eval .we-selected-summary .we-professor-heading {
  margin-bottom: 5px;
}
.waho-eval .we-selected-summary h3 {
  display: flex;
  align-items: baseline;
  gap: 9px;
  flex-wrap: wrap;
  font-size: 0.9375rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.waho-eval .we-selected-summary h3 > span {
  font-size: 0.75rem;
  color: var(--we-muted);
  font-weight: 400;
}
.waho-eval .we-selected-summary .we-sample-note {
  margin-top: 7px;
}
.waho-eval .we-selected-summary .we-professor-heading > .we-text-button {
  margin-left: 0;
  min-height: 32px;
}
.waho-eval .we-detail-context {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  flex: 1;
  min-width: 0;
  font-size: 0.75rem;
  color: var(--we-muted);
}
.waho-eval .we-detail-context strong {
  font-size: 0.8125rem;
  color: var(--we-text);
  overflow-wrap: anywhere;
}
.waho-eval .we-official > .we-toolbar {
  margin-top: 18px;
}
.waho-eval .we-review-date {
  font-size: 0.875rem;
  line-height: 1.5;
  font-weight: 600;
  color: var(--we-text);
}
.waho-eval .we-review-header {
  margin-bottom: 7px;
}
.waho-eval .we-review-visible-facts {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin-bottom: 13px;
}
.waho-eval .we-review-visible-facts > span {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-size: 0.75rem;
  line-height: 1.8;
  color: var(--we-muted);
  white-space: normal;
}
.waho-eval .we-review-visible-facts strong {
  color: var(--we-text);
  font-size: 0.8125rem;
  line-height: 1.5;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.waho-eval .we-review-visible-facts small {
  font-size: 0.6875rem;
  color: var(--we-muted);
}
.waho-eval .we-review-visible-facts strong[data-answer="yes"] {
  color: var(--we-green);
}
.waho-eval .we-review-visible-facts strong[data-answer="no"] {
  color: var(--we-amber);
}
.waho-eval .we-review-host-translation {
  min-width: 0;
  font-size: 0.875rem;
  line-height: 1.8;
  overflow-wrap: anywhere;
}
.waho-eval .we-review-translated {
  margin-top: 10px;
  padding-left: 12px;
  border-left: 2px solid var(--we-border);
}
.waho-eval .we-review-translated > .we-review-language {
  display: block;
  margin-bottom: 3px;
}
.waho-eval .we-review-provider {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 2px 6px;
  border: 1px solid var(--we-border);
  border-radius: 4px;
  font-size: 0.6875rem;
  line-height: 1.5;
  color: var(--we-muted);
  background: var(--we-soft);
  overflow-wrap: anywhere;
}
.waho-eval .we-review-translation-settings {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 20px;
  min-width: 0;
  margin: 9px 0 0;
  padding: 6px 12px;
  border: 1px solid var(--we-border);
  border-radius: 5px;
  background: var(--we-soft);
}
.waho-eval .we-review-translation-settings legend {
  padding: 0 4px;
  font-size: 0.6875rem;
  color: var(--we-muted);
}
.waho-eval .we-review-translation-settings label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  font-size: 0.75rem;
  color: var(--we-text);
  cursor: pointer;
}
.waho-eval .we-review-translation-settings input {
  accent-color: var(--we-brand);
  width: 14px;
  height: 14px;
  margin: 0;
  cursor: pointer;
}
@media (max-width: 660px) {
  .waho-eval .we-overview-heading {
    gap: 8px 12px;
    margin-top: 15px;
  }
  .waho-eval .we-overview-heading h3 {
    font-size: 0.8125rem;
  }
  .waho-eval .we-teacher-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 11px 8px;
    padding: 11px 10px;
  }
  .waho-eval .we-overview-person {
    grid-column: 1;
    grid-row: 1;
    align-items: flex-start;
  }
  .waho-eval .we-overview-person .we-avatar {
    width: 28px;
    height: 28px;
    font-size: 0.75rem;
    border-radius: 6px;
  }
  .waho-eval .we-overview-action {
    grid-column: 2;
    grid-row: 1;
    max-width: 88px;
  }
  .waho-eval .we-overview-rmp-scores,
  .waho-eval .we-overview-official-scores {
    grid-column: 1/-1;
    grid-row: 2;
    gap: 20px;
    padding-left: 37px;
  }
  .waho-eval .we-mini-rating-heading strong {
    font-size: 0.9375rem;
  }
  .waho-eval .we-mini-sparkline {
    height: 25px;
    max-width: 130px;
  }
  .waho-eval .we-selected-summary {
    margin-top: 15px;
    padding-top: 13px;
  }
  .waho-eval .we-selected-summary .we-professor-heading {
    gap: 4px 8px;
  }
  .waho-eval .we-selected-summary h3 {
    font-size: 0.875rem;
  }
  .waho-eval .we-review-date {
    font-size: 0.875rem;
  }
  .waho-eval .we-review-visible-facts {
    gap: 3px 12px;
    margin-bottom: 11px;
  }
  .waho-eval .we-review-reading {
    gap: 2px 12px;
  }
  .waho-eval .we-review-translated {
    padding-left: 10px;
  }
}
@media (pointer: coarse) {
  .waho-eval .we-review-translation-settings label {
    min-height: 44px;
  }
  .waho-eval .we-selected-summary .we-professor-heading > .we-text-button {
    min-height: 44px;
  }
}

.waho-eval .we-roster-profile {
  border-top: 1px solid var(--we-border);
}
.waho-eval .we-teacher-row-static {
  border-left: 0;
  border-bottom: 0;
  padding-left: 0;
  padding-right: 0;
  background: transparent;
}
.waho-eval .we-teacher-row-static:hover {
  background: transparent;
}
.waho-eval .we-roster-profile > .we-method {
  border-top: 0;
  padding-top: 0;
}
.dw-inline-help {
  position: relative;
  display: inline-flex;
}
.dw-inline-help > summary {
  list-style: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  min-height: 20px;
  cursor: pointer;
  color: var(--dw-muted);
}
.dw-inline-help > p {
  position: absolute;
  z-index: 5;
  left: 0;
  top: 25px;
  width: min(240px, 60vw);
  border: 1px solid var(--dw-line);
  background: var(--dw-bg);
  padding: 10px;
  border-radius: 6px;
  box-shadow: 0 5px 18px #0002;
  font-size: 12px !important;
  color: var(--dw-text) !important;
  line-height: 1.65;
}
.dw-native-watch .enrollment-watch-copy {
  padding-top: 0 !important;
  gap: 2px !important;
}
.dw-native-watch .enrollment-watch-copy > strong {
  font-size: 12px !important;
  line-height: 18px;
}
.dw-native-watch .enrollment-watch-copy > small {
  font-size: 11px !important;
  line-height: 16px;
}
.dw-native-watch .enrollment-watch-toggle {
  align-items: center !important;
  gap: 8px !important;
  min-height: 32px !important;
}
.dw-native-watch .enrollment-watch-toggle > input {
  margin-top: 0 !important;
  width: 32px !important;
  height: 20px !important;
  flex-basis: 32px !important;
}
.dw-native-watch .enrollment-watch-toggle > input:after {
  width: 14px !important;
  height: 14px !important;
}
.dw-native-watch .enrollment-watch-toggle > input:checked:after {
  transform: translateX(12px) !important;
}
.dw-native-watch .enrollment-watch-frequency {
  align-self: center;
  font-size: 11px !important;
}
.dw-native-watch .enrollment-watch-interval {
  min-height: 30px !important;
  height: auto !important;
  font-size: 12px !important;
  width: 74px !important;
  min-width: 74px !important;
  background: var(--dw-bg) !important;
  box-shadow: none;
}
.dw-reader .syllabus-viewer {
  --primary: var(--dw-brand);
}
.dw-highlight-text {
  white-space: normal;
}
.dw-highlight-text h1,
.dw-highlight-text h2,
.dw-highlight-text h3 {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.6;
  margin: 0 0 7px;
}
.dw-highlight-text p {
  margin: 0 0 7px;
}
.dw-highlight-text table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 12px;
}
.dw-highlight-text th,
.dw-highlight-text td {
  text-align: left;
  border-bottom: 1px solid var(--dw-line);
  padding: 5px 8px;
  overflow-wrap: anywhere;
  font-weight: 400;
}
.dw-highlight-text th {
  font-size: 11px;
  color: var(--dw-muted);
}
.dw-highlight-text blockquote {
  border-left: 2px solid var(--dw-line);
  margin: 10px 0;
  padding-left: 10px;
}
.dw-highlight-text ul,
.dw-highlight-text ol {
  padding-left: 20px;
  list-style: revert;
}
.dw-course-context > div {
  padding: 4px 8px !important;
  border-radius: 5px !important;
}
.dw-document-translation > section {
  margin: 0 !important;
  padding: 9px 11px !important;
  border-radius: 7px !important;
}
.dw-document-translation > section strong {
  font-size: 12px !important;
}
.dw-document-translation > section small,
.dw-document-translation > section label {
  font-size: 11px !important;
}
.dw-document-translation > section > div:nth-child(2) {
  margin-top: 10px !important;
  gap: 9px !important;
}
.dw-document-translation > section button {
  min-height: 30px !important;
  height: auto !important;
  font-size: 12px !important;
  box-shadow: none !important;
}
.dw-document-translation > section p {
  font-size: 11px !important;
  line-height: 1.6 !important;
  margin-top: 7px !important;
}
.dw-native-highlights > section {
  margin: 12px 0 !important;
  border-radius: 7px !important;
}
.dw-native-highlights [role="tablist"] {
  min-height: 30px !important;
  box-shadow: none !important;
  margin: 5px 10px !important;
}
.dw-native-highlights [role="tab"] {
  min-height: 28px !important;
  height: auto !important;
  font-size: 12px !important;
  padding: 4px 8px !important;
}
.dw-native-highlights [role="tabpanel"] > div {
  padding: 10px 12px !important;
  max-height: 175px !important;
}
.dw-native-highlights [role="tabpanel"] p {
  font-size: 12px !important;
  line-height: 1.7 !important;
}
.dw-native-highlights [role="tabpanel"] > button {
  min-height: 30px !important;
  padding: 6px 12px !important;
  font-size: 12px !important;
}

@media (pointer: coarse) {
  .dw-section-seats [data-section-availability] button {
    min-width: 44px;
    min-height: 44px;
  }
  .dw-inline-help > p {
    top: 45px;
  }
}
@media (pointer: coarse) {
  .dw-filter-line {
    grid-template-columns: 100px minmax(0, 1fr);
  }
  .dw-inline-help > summary {
    min-width: 44px;
    min-height: 44px;
  }
  .dw-native-watch .enrollment-watch-toggle {
    min-height: 44px !important;
  }
  .dw-native-watch .enrollment-watch-interval {
    min-height: 44px !important;
  }
}
.dw-course-context,
.dw-attributes {
  align-items: center;
}
.dw-attributes li {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
}
.dw-section[data-matches="false"],
.dw-syllabus-choice:is([data-available="false"], [data-filter-match="false"]) {
  background-image: repeating-linear-gradient(
    135deg,
    transparent 0,
    transparent 9px,
    color-mix(in srgb, var(--dw-muted) 9%, transparent) 9px,
    color-mix(in srgb, var(--dw-muted) 9%, transparent) 11px
  );
}
.dw-section-detail dt {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 24px;
}
.dw-meeting-strip + .dw-meeting-place {
  margin-top: 7px;
}
.dw-meeting-place + .dw-meeting-dates {
  margin-top: -2px;
}
.dw-filter-content {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 125px), 1fr));
  align-items: start;
}
.dw-filter-content .dw-filter-line {
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
}
.dw-filter-content .dw-time-preferences {
  grid-column: 1/-1;
}
.dw-small-score .dw-score-meter {
  position:absolute;left:5px;right:5px;bottom:0;
  display: block;
  grid-column: 1/-1;
  height: 3px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--dw-line);
}
.dw-section-meetings > .dw-meeting + .dw-meeting-dates { margin-top: -8px; }
.dw-week-strip.w-47 { width: min(100%, 11.75rem) !important; }
.dw-score-meter i {
  display: block;
  height: 100%;
  background: currentColor;
}
.dw-syllabus-meetings > span {
  white-space: normal;
  overflow-wrap: anywhere;
}
`;
