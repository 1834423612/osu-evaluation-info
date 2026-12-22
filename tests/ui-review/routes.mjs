const id = "12345678-1234-4234-8234-123456789abc";
const key = "#k=" + "a".repeat(43);
export const routes = [
  ["home", "/", "Calculus I"],
  ["rmp", "/rmp", "Sam Field"],
  ["rmp-profile", "/rmp/123", "Sam Field"],
  ["saved", "/saved"],
  ["planning", "/planning"],
  ["planning-share", "/planning/share/" + id + key, "Autumn study plan"],
  ["calendar", "/calendar"],
  ["timetable", "/timetable"],
  ["gpa", "/gpa"],
  ["calendar-shared", "/calendar/shared?id=" + id + key, "Study group"],
  ["popular", "/popular", "Calculus I"],
  ["updates", "/updates", "Calculus I"],
  ["history", "/history"],
  ["account", "/account", "alex@example.test"],
  ["share", "/share"],
  ["share-preview", "/share/" + id + key, "Autumn courses"],
  ["transfer", "/transfer"],
  ["transfer-receive", "/transfer/" + id + key, "Autumn courses"],
  ["reference", "/reference"],
  ["methodology", "/methodology"],
  ...["terms", "privacy", "security"].map((doc) => [
    "legal-" + doc,
    "/legal/" + doc,
  ]),
  ["diagnostics", "/diagnostics"],
  ["admin-rmp", "/admin/rmp", "Sam Field"],
  ["admin-statistics", "/admin/statistics", "123"],
  ["admin-users", "/admin/users", "alex@example.test"],
  ["not-found", "/ui-review-missing"],
];
export const states = [
  [
    "account-guest",
    "/account",
    /Welcome back|欢迎回来|Sign in to your account|登录账号/i,
  ],
  [
    "permission-denied",
    "/admin/users",
    /Administrator access required|需要管理员权限/,
  ],
  ["rmp-empty", "/rmp", /No matching profiles|没有找到相关档案/],
  ["rmp-error", "/rmp", /Could not load RMP data|RMP 数据暂不可用/],
  ["plan-expired", "/planning/share/" + id + key, /expired|过期/i],
  ["plan-denied", "/planning/share/" + id + key, /expired|过期/i],
  ["calendar-missing", "/calendar/shared", /incomplete|不完整/i],
  ["calendar-expired", "/calendar/shared?id=" + id + key, /expired|过期/i],
  [
    "calendar-empty",
    "/calendar/shared?id=" + id + key,
    /No calendars in this share|此分享中没有日历/i,
  ],
  ["collection-expired", "/share/" + id + key, /expired|过期/i],
  [
    "transfer-expired",
    "/transfer/" + id + key,
    /expired or completed|已过期或已完成/i,
  ],
  ["transfer-claimed", "/transfer/" + id + key, /Another device|其他设备/i],
];
export const highRisk = [
  "home",
  "rmp-profile",
  "planning",
  "calendar",
  "admin-users",
  "reference",
];
export function localOrigin(value) {
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  )
    throw Error("Supply a local HTTP server");
  return url.origin;
}
