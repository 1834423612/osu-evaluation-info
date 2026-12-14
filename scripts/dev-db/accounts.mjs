import { execFileSync } from "node:child_process";
import { hashPassword } from "better-auth/crypto";
import { POLICY_VERSION } from "../../src/content/legal/policy.ts";
import { changeAdminRole } from "../../src/lib/auth/admin-roles.ts";
import { userDataTable } from "../../src/lib/user-data/namespace.ts";
import { validateSandbox, sampleId } from "./environment.mjs";

export async function seed(db) {
  validateSandbox(process.env);
  for (const file of ["auth-migrate", "migrate"]) {
    execFileSync(
      process.execPath,
      ["scripts/user-data/" + file + ".mjs", "--apply"],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
  }
  for (const [login, name] of [
    ["alex", "Alex"],
    ["jordan", "Jordan"],
    ["sam", "Sam"],
    ["guest", "Robin"],
  ]) {
    const id = sampleId(login);
    const email = "dev-" + login + "@example.invalid";
    const password = await hashPassword(process.env.WAHO_SEED_LOGIN);
    await db.query(
      "INSERT INTO " +
        userDataTable("user") +
        ' (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',
      [id, name, email],
    );
    await db.query(
      "INSERT INTO " +
        userDataTable("account") +
        ' (id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES ($1,$1,\'credential\',$1,$2,now(),now())',
      [id, password],
    );
    await db.query(
      "INSERT INTO " +
        userDataTable("policy_acceptance") +
        "(user_id,version) VALUES ($1,$2)",
      [id, POLICY_VERSION],
    );
    // Alex and the unverified account exercise the true never-configured default.
    // The other two keep an explicit nickname opt-in and opt-out respectively.
    if (login === "jordan" || login === "sam")
      await db.query(
        "INSERT INTO " +
          userDataTable("public_profile") +
          "(user_id,display_name,show_name,show_nickname,show_email) VALUES ($1,'',false,$2,false)",
        [id, login === "jordan"],
      );
    if (login !== "guest")
      await db.query(
        "INSERT INTO " +
          userDataTable("institutional_email") +
          "(user_id,email) VALUES ($1,$2)",
        [id, id + "@example.invalid"],
      );
  }
  await changeAdminRole(
    db.query.bind(db),
    {
      userId: sampleId("alex"),
      action: "grant",
      reason: "Local development fixture",
    },
    { actor: "local-seed", userId: null },
  );
}
