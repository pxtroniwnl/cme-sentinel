import { getTranslations } from "next-intl/server";

type Stop = {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  tags: string[];
};

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "home" });
  const stops = t.raw("stops") as Stop[];

  return (
    <div>
      <section className="mx-auto max-w-3xl px-4 pt-16 pb-10 text-center">
        <p className="text-xs font-semibold tracking-[0.18em] text-cme-accent">
          {t("hero.eyebrow")}
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-slate-50 sm:text-5xl">
          {t("hero.title")}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-cme-text-muted">
          {t("hero.body")}
        </p>
        <a href="#stop-viaje" className="btn btn-primary mt-6">
          {t("hero.cta")}
        </a>
      </section>

      <div className="mx-auto max-w-3xl space-y-6 px-4 pb-16">
        {stops.map((stop) => (
          <section key={stop.id} id={`stop-${stop.id}`} className="cme-panel p-5">
            <p className="panel-title">{stop.eyebrow}</p>
            <h2 className="text-lg font-semibold text-slate-50">
              {stop.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-cme-text-muted">
              {stop.body}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {stop.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-control border border-cme-border bg-cme-surface-2 px-1.5 py-0.5 text-[11px] text-cme-text-faint"
                >
                  {tag}
                </span>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
