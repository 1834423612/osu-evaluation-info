"use client";
import { useRef, type ReactNode } from "react";
import { Iconify } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { text, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function AdminHeading({
  section,
  title,
  description,
  actions,
}: {
  section: "users" | "analytics" | "bindings" | "feedback" | "moderation";
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <PageHeader
      className="relative isolate mb-4 gap-y-2 border-b border-border pb-4 sm:mb-5 sm:pl-24 [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1.5 [&_a]:text-control [&_a]:text-[#554186] [&_a]:hover:underline"
      title={
        <>
          <svg
            aria-hidden="true"
            viewBox="0 0 100 80"
            fill="none"
            className="absolute -top-1 -left-1 hidden w-[5.5rem] sm:block"
          >
            <path
              d="M10 19Q11 15 16 16L79 26L73 70L9 60Q4 59 5 54Z"
              fill="#f3b647"
              stroke="#b87915"
              strokeWidth="1.3"
            />
            <g transform="rotate(-7 48 38)" strokeLinecap="round">
              <rect
                x="18"
                y="10"
                width="62"
                height="58"
                rx="4"
                fill="#544777"
              />
              <rect
                x="23"
                y="8"
                width="57"
                height="56"
                rx="3"
                fill="#fff6da"
                stroke="#544777"
                strokeWidth="1.5"
              />
              <path
                d="M18 21h10m-10 11h10M18 43h10M18 54h10"
                stroke="#ad9774"
                strokeWidth="3.5"
              />
              <path d="M35 17H68" stroke="#cc454c" strokeWidth="3" />
              <path d="M35 24H59M35 54H68" stroke="#e4c79c" strokeWidth="2" />
              {section === "users" ? (
                <g fill="#76669d">
                  <circle cx="43" cy="35" r="5" />
                  <path d="M34 48a9 7 0 0 1 18 0Z" />
                  <path
                    d="M56 34h13M56 41h8"
                    stroke="#76669d"
                    strokeWidth="2"
                  />
                </g>
              ) : section === "feedback" ? (
                <g stroke="#74609d" strokeWidth="2.4">
                  <rect
                    x="35"
                    y="29"
                    width="34"
                    height="21"
                    rx="2"
                    fill="#ffe9a9"
                  />
                  <path d="m36 31 16 11 16-11" />
                </g>
              ) : section === "moderation" ? (
                <g stroke="#74609d" strokeWidth="2.3" strokeLinejoin="round">
                  <path d="M35 29h34v16H50l-8 5v-5h-7z" />
                  <path d="M42 35h20M42 40h12" />
                </g>
              ) : section === "analytics" ? (
                <g stroke="#74609d" strokeWidth="6">
                  <path d="M39 47v-8m10 8V32m10 15V37m10 10V28" />
                </g>
              ) : (
                <g stroke="#76669d" strokeWidth="2.8">
                  <path d="M51 31H42a8 8 0 0 0 0 16h9m4 0h9a8 8 0 0 0 0-16h-9m-11 8h19" />
                </g>
              )}
              <path
                d="M70 2v10q0 5-5 5t-5-5V4q0-2 2-2t2 2v8"
                stroke="#988055"
                strokeWidth="1.8"
              />
            </g>
            <path
              d="M69 49q7 0 13-5 6 5 13 5 2 15-13 23-15-8-13-23Z"
              fill="#11685c"
              stroke="#fff6da"
              strokeWidth="2"
            />
            <path
              d="m76 57 4 4 8-8"
              stroke="#fff6da"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M8 1q0 8 8 8-8 0-8 8 0-8-8-8 8 0 8-8m84 16q0 5 5 5-5 0-5 5 0-5-5-5 5 0 5-5"
              fill="#ce8919"
            />
          </svg>
          {title}
        </>
      }
      description={description}
      actions={actions}
    />
  );
}

export function AdminSearch({
  locale,
  label,
  placeholder,
  value,
  onChange,
  maxLength = 200,
  onClear,
  children,
  className,
}: {
  locale: Locale;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (next: string) => void;
  maxLength?: number;
  onClear?: () => void;
  children?: ReactNode;
  className?: string;
}) {
  const search = useRef<HTMLInputElement>(null);
  const clear = () => {
    onChange("");
    onClear?.();
    search.current?.focus();
  };
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-1.5 rounded-lg border border-[#a69bae] bg-card px-2.5 py-1 text-control shadow-xs focus-within:border-[#5e4787] focus-within:ring-2 focus-within:ring-[#70589a]/20",
        className,
      )}
    >
      <Iconify
        iconify="lucide:search"
        size={17}
        className="shrink-0 text-[#63498b]"
      />
      <SearchField
        ref={search}
        maxLength={maxLength}
        aria-label={label}
        value={value}
        placeholder={placeholder ?? label}
        onValueChange={onChange}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            event.stopPropagation();
            clear();
          }
        }}
        className="h-9 min-w-0 flex-1 bg-transparent text-control text-foreground outline-none! placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={clear}
          aria-label={text(locale, "Clear search", "清除搜索内容")}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Iconify iconify="lucide:x" size={16} />
        </button>
      )}
      {children}
    </div>
  );
}
