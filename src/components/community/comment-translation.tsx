"use client";
import { useEffect, useState } from "react";
import { TranslateText } from "@/components/translation/translate-text";
import type { Locale } from "@/lib/i18n";
import {
  commentLanguage,
  refineCommentLanguage,
  type CommentLanguage,
} from "@/lib/translation/comment-language";

export function CommentTranslation({
  text,
  locale,
}: {
  text: string;
  locale: Locale;
}) {
  const [detected, setDetected] = useState<{
    text: string;
    language: CommentLanguage;
  } | null>(null);
  const language =
    detected?.text === text ? detected.language : commentLanguage(text);
  useEffect(() => {
    let active = true;
    void refineCommentLanguage(text).then((result) => {
      if (active && result) setDetected({ text, language: result });
    });
    return () => {
      active = false;
    };
  }, [text]);

  if (!language || language === locale)
    return (
      <p
        className="mt-1 text-body text-pretty wrap-anywhere whitespace-pre-wrap text-[#34312c]"
        dir="auto"
      >
        {text}
      </p>
    );

  return (
    <TranslateText
      key={locale + language}
      text={text}
      locale={locale}
      commentSource={language}
      className="mt-1 text-body text-pretty wrap-anywhere text-[#34312c]"
    />
  );
}
