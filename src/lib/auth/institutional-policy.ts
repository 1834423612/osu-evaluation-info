import { publicNickname } from "./alias.ts";

export function isInstitutionalEmail(email: string) {
  return /^[^@\s]+@(?:osu\.edu|osumc\.edu)$/i.test(email);
}
export type PublicProfile = {
  display_name: string;
  show_name: boolean;
  show_nickname: boolean;
  show_email: boolean;
};
export function publicAuthor(
  user: { id?: string; name: string; email: string },
  preferences: PublicProfile,
) {
  const nickname = preferences.show_nickname && publicNickname(user);
  return {
    ...(preferences.show_name && preferences.display_name
      ? { name: preferences.display_name }
      : {}),
    ...(nickname ? { nickname } : {}),
    ...(preferences.show_email ? { email: user.email } : {}),
  };
}
