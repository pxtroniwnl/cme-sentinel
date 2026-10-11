import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "app" });

  return {
    title: t("title"),
    description: t("body"),
    robots: { index: false, follow: true },
  };
}

export default async function AppPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const t = await getTranslations({ locale, namespace: "app" });

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-20 pb-16 sm:pt-28">
      <p className="font-mono text-[11px] font-medium tracking-[0.22em] text-cme-accent uppercase">
        {t("eyebrow")}
      </p>
      <h1 className="mt-6 text-3xl leading-[1.1] font-semibold tracking-tight text-balance text-slate-50 sm:text-4xl">
        {t("title")}
      </h1>
      <p className="mt-6 max-w-2xl text-base leading-relaxed text-pretty text-cme-text-muted">
        {t("body")}
      </p>
      <p className="mt-4 font-mono text-xs text-cme-text-faint">
        {t("route")}
      </p>
      <Link href="/" className="btn btn-secondary mt-10 px-3.5 py-2 text-sm">
        {t("back")}
      </Link>
    </div>
  );
}
