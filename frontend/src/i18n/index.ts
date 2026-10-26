import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { en } from "./en";
import { es } from "./es";

export type Messages = typeof es;
export type Lang = "es" | "en";

const KEY = "lang";
const tables: Record<Lang, Messages> = { es, en };

export const detectLang = (stored: string | null, nav: string | undefined): Lang =>
  stored === "es" || stored === "en" ? stored : nav?.toLowerCase().startsWith("en") ? "en" : "es";

export const format = (s: string, vars?: Record<string, string | number>) =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;

export type T = (key: keyof Messages, vars?: Record<string, string | number>) => string;

export const lookup = (t: T, prefix: string, v: string) => {
  const k = `${prefix}_${v}`;
  return k in es ? t(k as keyof Messages) : v;
};

const initial = (): Lang => {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch {
    stored = null;
  }
  return detectLang(stored, typeof navigator === "undefined" ? undefined : navigator.language);
};

const Ctx = createContext<[Lang, (l: Lang) => void]>(["es", () => {}]);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(initial);
  const setLang = (l: Lang) => {
    set(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {
      return;
    }
  };
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<[Lang, (l: Lang) => void]>(() => [lang, setLang], [lang]);
  return createElement(Ctx.Provider, { value }, children);
}

export const useLang = () => useContext(Ctx);

export function useT(): T {
  const [lang] = useLang();
  return useMemo(() => (key, vars) => format(tables[lang][key], vars), [lang]);
}
