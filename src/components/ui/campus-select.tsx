"use client";

import type { ComponentProps } from "react";
import { campusOptions, localizedCampus, type Locale } from "@/lib/i18n";
import { CampusIcon, CampusOptionText } from "./campus-label";
import { ChoiceSelect } from "./choice-select";

type CampusSelectProps = Omit<
  ComponentProps<typeof ChoiceSelect>,
  "children" | "optionIcon" | "renderOption"
> & {
  locale: Locale;
  includeAll?: boolean;
  lowercase?: boolean;
};

export function CampusSelect({
  locale,
  includeAll = false,
  lowercase = false,
  ...props
}: CampusSelectProps) {
  const code = (value: string) => (lowercase ? value : value.toUpperCase());
  return (
    <ChoiceSelect
      {...props}
      optionIcon={(value) => <CampusIcon value={value} />}
      renderOption={(value) => (
        <CampusOptionText value={value} locale={locale} />
      )}
    >
      {includeAll && <option value={code("all")} label={localizedCampus("all", locale)}>All campuses</option>}
      {campusOptions.map((campus) => (
        <option key={campus.value} value={code(campus.value)} label={campus[locale]}>
          {campus.en}
        </option>
      ))}
    </ChoiceSelect>
  );
}
