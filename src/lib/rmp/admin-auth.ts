import { validIngressProof } from "../../../scripts/rmp/dev-ingress-proof.mjs";
type AdminAccount = {
  user: { id: string; email: string; emailVerified: boolean };
  session: { createdAt: Date | string; expiresAt: Date | string };
} | null;
export function rmpResearchTokenSupplied(request: Request) {
  return /waho-rmp-ai_/i.test(request.headers.get("authorization") ?? "");
}
export function rmpAdminAccess(
  request: Request,
  account: AdminAccount,
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
  accountIsAdmin = false,
) {
  if (rmpResearchTokenSupplied(request)) return null;
  const target = new URL(request.url);
  if (
    env.NODE_ENV === "development" &&
    // In the sample database, the active account determines the role on every device.
    env.NEXT_PUBLIC_WAHO_SANDBOX !== "1" &&
    validIngressProof(
      request.headers.get("x-rmp-ingress"),
      request.method,
      target.pathname + target.search,
      env.RMP_DEV_INGRESS_SECRET,
      now,
    )
  )
    return { actor: "development:private-network", development: true };
  const created = account ? new Date(account.session.createdAt).getTime() : NaN;
  const expires = account ? new Date(account.session.expiresAt).getTime() : NaN;
  if (
    !account?.user.emailVerified ||
    !accountIsAdmin ||
    !Number.isFinite(created) ||
    created > now + 1000 ||
    !Number.isFinite(expires) ||
    expires <= now
  )
    return null;
  return { actor: "account:" + account.user.id, development: false };
}
