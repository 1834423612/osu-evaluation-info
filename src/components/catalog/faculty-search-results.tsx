"use client";

import Link from "next/link";
import { useRmpResource } from "@/hooks/use-rmp-resource";
import { localizedCampus, text, type Locale } from "@/lib/i18n";
import { rmpNameTokens } from "@/lib/rmp/library-input";
import type { RmpProfile } from "@/lib/rmp/library-types";
import { RmpIdentityBadge } from "@/components/rmp/library-shared";
import { Iconify } from "@/components/ui/icons";

type Profile = Pick<RmpProfile, "id" | "name" | "department" | "username">;

type Props = { query: string; campus: string; locale: Locale };

export function FacultySearchResults(props: Props) {
  return rmpNameTokens(props.query).length ? (
    <FacultyMatches {...props} />
  ) : null;
}

function FacultyMatches({ query, campus, locale }: Props) {
  const params = new URLSearchParams({ q: query, campus });
  const { data, error } = useRmpResource<{ profiles: Profile[] }>(
    `/api/rmp/professors/names?${params}`,
  );
  if (!error && !data?.profiles?.length) return null;
  const title = text(locale, "RMP faculty profiles", "RMP 教师档案");
  return (
    <section
      aria-label={title}
      className="mt-4 rounded-lg border border-border bg-card px-4 py-3"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-card-title font-semibold">{title}</h2>
        <span className="text-meta text-muted-foreground">
          {localizedCampus(campus, locale)}
        </span>
        <Link
          href={`/rmp?${params}`}
          className="ml-auto text-meta font-medium text-primary underline-offset-4 hover:underline"
        >
          {text(locale, "Search faculty library", "在教师库中搜索")}
        </Link>
      </div>
      {error ? (
        <p className="mt-2 text-meta text-muted-foreground" role="status">
          {text(
            locale,
            "Faculty profiles are temporarily unavailable.",
            "教师档案暂时无法加载。",
          )}
        </p>
      ) : (
        <ul className="mt-2 grid min-w-0 gap-x-4 gap-y-1 sm:grid-cols-2">
          {data?.profiles.map((profile) => (
            <li key={profile.id} className="min-w-0">
              <Link
                href={`/rmp/${profile.id}`}
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-md py-1.5 hover:bg-muted"
              >
                <Iconify
                  iconify="lucide:user-round"
                  size={16}
                  className="shrink-0 text-muted-foreground"
                />
                <span className="grid min-w-0 flex-1">
                  <span className="text-control font-semibold wrap-anywhere text-foreground">
                    {profile.name}
                  </span>
                  {profile.department && (
                    <span className="text-meta wrap-anywhere text-muted-foreground">
                      {profile.department}
                    </span>
                  )}
                </span>
                <RmpIdentityBadge profile={profile} locale={locale} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
