import { Iconify } from "@/components/ui/icons";
import { GitHubMark } from "@/components/brand/github-mark";
import { brand } from "@/lib/brand";
import { text, type Locale } from "@/lib/i18n";
export function OpenSourceNotice({
  locale,
  compact = false,
}: {
  locale: Locale;
  compact?: boolean;
}) {
  return (
    <a
      className={`flex min-w-0 items-center rounded-lg border border-[#46505e] text-[#f2f5f9] no-underline transition-[border-color,box-shadow] duration-180 ease-[ease] [background:linear-gradient(135deg,_#303844,_#222831)] hover:border-[#718197] hover:shadow-[0_4px_15px_rgb(24_31_41_/_14%)] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring motion-reduce:transition-none ${compact ? "min-h-9 w-fit gap-2.5 px-2.75 py-2 max-[640px]:gap-1.5 max-[640px]:rounded-[10px] max-[640px]:px-2.25 max-[640px]:py-1.75" : "w-full gap-2 px-2.25 py-1.75 max-[640px]:grid max-[640px]:grid-cols-[14px_minmax(0,_1fr)_10px] max-[640px]:gap-x-1.5 max-[640px]:gap-y-0.75 max-[640px]:px-2 max-[640px]:py-1.5"}`}
      href={brand.links.repository}
      target="_blank"
      rel="noopener noreferrer"
      data-open-source
      title={text(
        locale,
        "This project is open source on GitHub",
        "本项目完全开源，欢迎在 GitHub 查看代码",
      )}
    >
      <GitHubMark
        size={18}
        className={`shrink-0 ${compact ? "max-[640px]:size-4.25" : "size-3.75 max-[640px]:size-3.5"}`}
      />
      <span
        className={`grid min-w-0 flex-1 ${compact ? "gap-0.75" : "gap-0.5 max-[640px]:contents"}`}
      >
        <strong
          className={`text-meta leading-[1.5] ${compact ? "font-medium whitespace-nowrap" : "font-semibold max-[640px]:col-2 max-[640px]:row-1"}`}
        >
          {text(
            locale,
            compact ? "GitHub · Open source" : "Open source",
            compact ? "GitHub · 完全开源" : "代码完全开源",
          )}
        </strong>
        {!compact ? (
          <span className="text-meta leading-[1.6] text-pretty text-[#c2cbd8] max-[640px]:col-span-full max-[640px]:row-2 max-[640px]:leading-[1.5]">
            {text(locale, "Review & contribute.", "审查代码，欢迎参与改进。")}
          </span>
        ) : null}
      </span>
      <Iconify
        iconify="lucide:arrow-up-right"
        size={12}
        className={`shrink-0 text-[#a9b8cc] ${compact ? "max-[640px]:size-4.25" : "size-2.75 max-[640px]:col-3 max-[640px]:row-1"}`}
        aria-hidden="true"
      />
    </a>
  );
}
