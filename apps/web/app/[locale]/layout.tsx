import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import "@phosphor-icons/web/regular";

import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { routing } from "@/i18n/routing";
import { geistMono, geistSans } from "@/fonts";
import { SITE_NAME, SITE_URL } from "@/site";
import "../globals.css";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "metadata" });

  return {
    metadataBase: new URL(SITE_URL),
    title: t("title"),
    description: t("description"),
    applicationName: SITE_NAME,
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = await getMessages();
  const t = await getTranslations({ locale, namespace: "layout" });

  return (
    <html lang={locale}>
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <NextIntlClientProvider messages={messages}>
          <div className="flex min-h-screen flex-col">
            <header className="sticky top-0 z-30 border-b border-cme-border bg-cme-bg/80 backdrop-blur-md">
              <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="brand-mark" aria-hidden="true">
                    <i className="ph ph-sun" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold tracking-wide text-slate-100">
                      CME Sentinel
                    </p>
                    <p className="truncate text-[11px] text-cme-text-faint">
                      {t("tagline")}
                    </p>
                  </div>
                </div>
                <LanguageSwitcher />
              </div>
            </header>

            <main className="flex-1">{children}</main>

            <footer className="border-t border-cme-border bg-cme-surface px-4 py-4 text-center text-[11px] text-cme-text-faint">
              <p>{t("footerAttribution")}</p>
              <p>{t("footerData")}</p>
              <p>{t("footerDisclaimer")}</p>
            </footer>
          </div>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
