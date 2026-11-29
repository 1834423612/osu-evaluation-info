import { authorizeAdminRequest } from "@/lib/auth/admin";
import { userJson, userRoute, UserDataError } from "@/lib/user-data/http";

export const runtime = "nodejs";
export async function GET(request: Request) {
  return userRoute(async () => {
    try {
      const access = await authorizeAdminRequest(request);
      return userJson({
        admin: true,
        development: access.development,
        accountId: access.userId ?? null,
        expiresAt: access.expiresAt ?? null,
      });
    } catch (error) {
      if (error instanceof UserDataError && error.status === 403)
        return userJson({
          admin: false,
          development: false,
          accountId: null,
          expiresAt: null,
        });
      throw error;
    }
  });
}
