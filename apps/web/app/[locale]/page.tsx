import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { Link, getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

type Stop = {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  tags: string[];
};

type RiskLayer = {
  id: string;
  name: string;
  note: string;
};

function languageAlternates() {
  const { locales, defaultLocale } = routing;

  return {
    ...Object.fromEntries(
      locales.map((current) => [
        current,
        getPathname({ href: "/", locale: current }),
      ]),
    ),
    "x-default": getPathname({ href: "/", locale: defaultLocale }),
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "metadata" });

  return {
    title: t("title"),
    description: t("description"),
    alternates: {
      canonical: getPathname({ href: "/", locale }),
      languages: languageAlternates(),
    },
    openGraph: {
      title: t("title"),
      description: t("description"),
      url: getPathname({ href: "/", locale }),
      siteName: "CME Sentinel",
      type: "website",
    },
  };
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "home" });
  const stops = t.raw("stops") as Stop[];
  const layers = t.raw("risk.layers") as RiskLayer[];

  return (
    <div className="pb-20">
      <section className="mx-auto w-full max-w-3xl px-4 pt-20 pb-16 sm:pt-28">
        <p className="font-mono text-[11px] font-medium tracking-[0.22em] text-cme-accent uppercase">
          {t("hero.eyebrow")}
        </p>
        <h1 className="mt-6 text-4xl leading-[1.08] font-semibold tracking-tight text-balance text-slate-50 sm:text-5xl">
          {t("hero.title")}
        </h1>
        <p className="mt-7 max-w-2xl text-base leading-relaxed text-pretty text-cme-text-muted">
          {t("hero.body")}
        </p>
        <Link
          href="/app"
          className="btn btn-primary mt-10 px-5 py-3 text-sm font-medium"
        >
          {t("hero.cta")}
          <span aria-hidden="true" className="ph ph-arrow-right" />
        </Link>
      </section>

      <ol className="mx-auto w-full max-w-3xl px-4">
        {stops.map((stop, index) => (
          <li
            key={stop.id}
            id={`stop-${stop.id}`}
            className="border-t border-cme-border py-11 first:border-t-0 sm:py-14"
          >
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-xs text-cme-accent tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <p className="text-[11px] font-semibold tracking-[0.18em] text-cme-text-faint uppercase">
                {stop.eyebrow}
              </p>
            </div>
            <h2 className="mt-4 text-2xl leading-tight font-semibold tracking-tight text-balance text-slate-50 sm:text-[1.75rem]">
              {stop.title}
            </h2>
            <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-pretty text-cme-text-muted">
              {stop.body}
            </p>
            <ul className="mt-5 flex flex-wrap gap-1.5">
              {stop.tags.map((tag) => (
                <li
                  key={tag}
                  className="rounded-control border border-cme-border bg-cme-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-cme-text-faint"
                >
                  {tag}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <section id="risk" className="mx-auto w-full max-w-3xl px-4 pt-16">
        <div className="cme-panel p-6 sm:p-8">
          <p className="font-mono text-[11px] font-medium tracking-[0.22em] text-cme-accent uppercase">
            {t("risk.eyebrow")}
          </p>
          <h2 className="mt-4 text-xl leading-tight font-semibold tracking-tight text-balance text-slate-50 sm:text-2xl">
            {t("risk.title")}
          </h2>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-pretty text-cme-text-muted">
            {t("risk.body")}
          </p>
          <dl className="mt-8 grid gap-6 sm:grid-cols-2">
            {layers.map((layer) => (
              <div key={layer.id} className="border-l border-cme-accent/40 pl-4">
                <dt className="text-sm font-medium text-slate-100">
                  {layer.name}
                </dt>
                <dd className="mt-2 text-[13px] leading-relaxed text-cme-text-muted">
                  {layer.note}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-8 border-t border-cme-border pt-6 text-[13px] leading-relaxed text-cme-text-faint">
            {t("risk.uncertainty")}
          </p>
        </div>
      </section>
    </div>
  );
}
