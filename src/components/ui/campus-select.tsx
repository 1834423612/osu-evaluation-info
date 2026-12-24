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
  placeholder?: string;
  triggerLabel?: string;
  lowercase?: boolean;
};

export function CampusSelect({
  locale,
  includeAll = false,
  placeholder,
  triggerLabel,
  lowercase = false,
  ...props
}: CampusSelectProps) {
  const code = (value: string) => (lowercase ? value : value.toUpperCase());
  return (
    <ChoiceSelect
      {...props}
      optionIcon={(value) =>
        triggerLabel ? (
          <>
            <span className="hidden border-r border-current/20 pr-1.5 font-medium [[data-slot=select-trigger]_&]:inline">
              {triggerLabel}
            </span>
            <CampusIcon value={value} />
          </>
        ) : value ? (
          <CampusIcon value={value} />
        ) : null
      }
      renderOption={(value) =>
        value ? <CampusOptionText value={value} locale={locale} /> : placeholder
      }
    >
      {placeholder && (
        <option value="" disabled label={placeholder}>
          {placeholder}
        </option>
      )}
      {includeAll && (
        <option value={code("all")} label={localizedCampus("all", locale)}>
          All campuses
        </option>
      )}
      {campusOptions.map((campus) => (
        <option
          key={campus.value}
          value={code(campus.value)}
          label={campus[locale]}
        >
          {campus.en}
        </option>
      ))}
    </ChoiceSelect>
  );
}
