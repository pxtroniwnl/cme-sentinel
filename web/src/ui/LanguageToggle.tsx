import { useLang, useT, type Lang } from "../i18n";

const LANGS: [Lang, "langEs" | "langEn", string][] = [
  ["es", "langEs", "ES"],
  ["en", "langEn", "EN"],
];

export default function LanguageToggle() {
  const t = useT();
  const [lang, setLang] = useLang();
  return (
    <div className="lang panel" role="group" aria-label={t("langLabel")}>
      {LANGS.map(([l, name, short]) => (
        <button key={l} type="button" lang={l} title={t(name)} aria-label={t(name)} aria-pressed={lang === l} onClick={() => setLang(l)}>
          {short}
        </button>
      ))}
    </div>
  );
}
