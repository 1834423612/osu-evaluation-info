"use client";
import { useEffect, useState } from "react";
import { Iconify } from "@/components/ui/icons";

export function DocumentOutline({
  label,
  sections,
}: {
  label: string;
  sections: readonly { id: string; title: string }[];
}) {
  const [current, setCurrent] = useState("");
  useEffect(() => {
    const targets = sections
      .map(({ id }) => document.getElementById(id))
      .filter((element) => element !== null);
    if (!targets.length) return;
    let frame = 0;
    function measure() {
      frame = 0;
      const top = parseFloat(getComputedStyle(targets[0]).scrollMarginTop) + 8;
      const atEnd =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2;
      const selected = atEnd
        ? targets.at(-1)
        : targets.findLast(
            (element) => element.getBoundingClientRect().top <= top,
          );
      setCurrent((selected ?? targets[0]).id);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [sections]);
  const links = sections.map(({ title, id }, index) => (
    <a
      key={id}
      href={`#${id}`}
      aria-current={current === id ? "location" : undefined}
      className="flex min-h-10 items-baseline gap-2 border-l-2 border-transparent py-2 pr-1 pl-2 text-control leading-snug text-muted-foreground hover:text-foreground hover:underline aria-[current=location]:border-primary aria-[current=location]:font-semibold aria-[current=location]:text-primary"
      onClick={(event) =>
        event.currentTarget.closest("details")?.removeAttribute("open")
      }
    >
      <span className="font-mono text-meta tabular-nums" aria-hidden="true">
        {String(index + 1).padStart(2, "0")}
      </span>
      {title}
    </a>
  ));
  return (
    <>
      <details className="group/outline border-y border-border text-control md:hidden">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-primary [&::-webkit-details-marker]:hidden">
          <Iconify iconify="lucide:list" size={17} aria-hidden="true" />
          {label}
          <Iconify
            iconify="lucide:chevron-down"
            size={16}
            aria-hidden="true"
            className="ml-auto group-open/outline:rotate-180"
          />
        </summary>
        <nav aria-label={label} className="grid pb-2">
          {links}
        </nav>
      </details>
      <nav
        className="sticky top-[calc(var(--app-header-height)+1.5rem)] col-start-2 row-start-1 grid max-h-[calc(100dvh-var(--app-header-height)-3rem)] [scrollbar-width:thin] gap-y-0.5 overflow-y-auto pr-2 max-md:hidden"
        aria-label={label}
      >
        <strong className="mb-1 pl-2.5 text-meta font-semibold">{label}</strong>
        {links}
      </nav>
    </>
  );
}
