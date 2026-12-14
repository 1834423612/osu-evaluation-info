import { localDevHost } from "../../lib/development/hosts.ts";
import { isDevSandbox } from "../../lib/development/sandbox.ts";
import { text, type Locale } from "../../lib/i18n.ts";

// A usable pair belongs to the receiving browser and its current tab.
// Link to the normal workflow without copying any private link or pairing state.
export function transferPractice(locale: Locale) {
  if (
    typeof window === "undefined" ||
    !isDevSandbox() ||
    !localDevHost(
      window.location.hostname,
      process.env.NEXT_PUBLIC_WAHO_DEV_NAMES,
    )
  )
    return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  return {
    receiver: new URL("/transfer", window.location.origin).href,
    steps: [
      t(
        "Sign in as Alex. Open Device transfers and choose Transfer. Clear Select all. Pick one sample Jordan lacks (try CSE 2231), then choose Create transfer.",
        "登录 Alex，进入设备间转存，点「临时转存」。取消全选，只选一项 Jordan 没有的样例（如 CSE 2231），再点「创建转存」。",
      ),
      t(
        "Open the address below in a private window and sign in as Jordan. Enter the six-digit code from Alex, choose Request transfer and keep that tab open.",
        "用无痕窗口打开下方地址，登录 Jordan。输入 Alex 的六位配对码，点「请求接收」，保留此标签页。",
      ),
      t(
        "As Alex, compare the confirmation digits on both devices. If they match, choose Approve this device.",
        "回到 Alex 的窗口，核对两端的确认数字。一致时才点「允许此设备接收」。",
      ),
      t(
        "Return to the same Jordan tab. Choose Receive favorites, then Save selected. Check the new item in Favorites.",
        "在 Jordan 原标签页点「接收收藏」，再点「转存所选」，到收藏中核对新增项目。",
      ),
    ],
    expiry: t(
      "Pairing codes and requests each last up to 10 minutes. If expired, create a new transfer. This uses the normal transfer quota.",
      "配对码和接收请求各自最多有效 10 分钟。过期后请重新创建转存，仍计入正常转存额度。",
    ),
  };
}
