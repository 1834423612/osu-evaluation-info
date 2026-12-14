// Better Auth's "name" is the nickname entered at sign-up or in Account.
// The separately opted-in profile display_name and sign-in email are private.
type NicknameSource = { id?: string; name?: string | null };

export function publicNickname(user?: NicknameSource | null): string {
  const alias = user?.name?.trim() ?? "";
  if (
    !alias ||
    alias === user?.id ||
    alias.length > 60 ||
    /[@＠\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(alias)
  )
    return "";
  return alias;
}

// Only for a never-configured profile. A stored false is an explicit choice.
export function initialVisibility(user: NicknameSource) {
  return {
    display_name: "",
    show_name: false,
    show_nickname: !!publicNickname(user),
    show_email: false,
  };
}
