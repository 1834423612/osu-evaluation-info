import { text, type Locale } from "@/lib/i18n";
import { Iconify } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import type {
  TranslationModel,
  TranslationProvider,
} from "@/lib/translation/service";

const modelIcons = {
  auto: ["lucide:wand-sparkles", "text-primary"],
  chrome: ["lucide:laptop-minimal", "text-[#6650a5]"],
  "bilibili-35b": ["simple-icons:bilibili", "text-[#a32f62]"],
  "bilibili-9b": ["simple-icons:bilibili", "text-[#a32f62]"],
  ollama: ["lucide:sparkles", "text-[#166b50]"],
  google: ["lucide:languages", "text-[#285ea8]"],
} satisfies Record<TranslationModel, [string, string]>;

export function TranslationModelIcon({
  model,
  size = 15,
  disabled = false,
}: {
  model: TranslationModel | TranslationProvider;
  size?: number;
  disabled?: boolean;
}) {
  const key =
    model === "clients5" || model === "dict-chrome-ex" || model === "gtx"
      ? "google"
      : model;
  const [icon, color] = modelIcons[key];
  return (
    <Iconify
      iconify={icon}
      data-model={key}
      size={size}
      className={cn("shrink-0", disabled ? "text-muted-foreground" : color)}
    />
  );
}

function sourceDetails(provider: TranslationProvider, locale: Locale) {
  switch (provider) {
    case "bilibili-35b":
    case "bilibili-9b":
      return {
        kind: "bilibili",
        label: text(locale, "Bilibili Translation API", "Bilibili 翻译 API"),
        model:
          provider === "bilibili-35b"
            ? "Index-Translate-35B-A3B"
            : "Index-Translate-9B",
      };
    case "ollama":
      return {
        kind: "kjch",
        label: "kjch ai service",
        model: "",
      };
    case "chrome":
      return {
        kind: "local",
        label: text(locale, "On-device", "本机翻译"),
        model: "",
      };
    default:
      return {
        kind: "google",
        label: text(locale, "Google Translate", "Google 翻译"),
        model: "",
      };
  }
}

/** A batch can finish on several models, even when the reader selected only one. */
export function TranslationSources({
  providers,
  locale,
}: {
  providers: readonly TranslationProvider[];
  locale: Locale;
}) {
  const groups = new Map<
    string,
    {
      source: ReturnType<typeof sourceDetails>;
      ids: TranslationProvider[];
      models: string[];
    }
  >();
  for (const id of new Set(providers)) {
    const source = sourceDetails(id, locale);
    const group = groups.get(source.kind) ?? { source, ids: [], models: [] };
    group.ids.push(id);
    if (source.model) group.models.push(source.model);
    groups.set(source.kind, group);
  }
  return [...groups.values()].map(
    ({ source: { kind, label }, ids, models }) => (
      <span
        key={kind}
        className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-[#d4e2f6] bg-[#eff5fc] px-1.5 py-0.5 text-meta leading-[1.4] font-medium text-[#285ea8] data-[source=bilibili]:border-[#eacbd9] data-[source=bilibili]:bg-[#fff4f8] data-[source=bilibili]:text-[#a32f62] data-[source=kjch]:border-[#d0e8dd] data-[source=kjch]:bg-[#eff8f4] data-[source=kjch]:text-[#166b50] data-[source=local]:border-[#e3daf3] data-[source=local]:bg-[#f5f2fb] data-[source=local]:text-[#6650a5]"
        data-translation-provider={ids.join(" ")}
        data-source={kind}
        title={[
          text(locale, "Translation service", "翻译服务"),
          label,
          ...models,
        ].join(" · ")}
      >
        <TranslationModelIcon model={ids[0]} size={11} />
        <span>{label}</span>
      </span>
    ),
  );
}
