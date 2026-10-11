"use client";

import { useTransition } from "react";
import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";

export function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  const target = locale === "es" ? "en" : "es";
  const targetLabel = target === "en" ? "English" : "Español";

  return (
    <button
      type="button"
      aria-label={`Switch language to ${targetLabel}`}
      className="btn btn-secondary" data-v="2"
      disabled={pending}
      onClick={() =>
        startTransition(() => router.replace("/", { locale: target }))
      }
    >
      <span
        aria-hidden="true"
        className="font-mono-num text-[10px] tracking-widest"
      >
        {target.toUpperCase()}
      </span>
    </button>
  );
}
