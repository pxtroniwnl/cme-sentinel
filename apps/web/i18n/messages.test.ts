import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));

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

type Risk = {
  eyebrow: string;
  title: string;
  body: string;
  layers: RiskLayer[];
  uncertainty: string;
};

type Messages = {
  metadata: Record<string, string>;
  layout: Record<string, string>;
  home: {
    hero: Record<string, string>;
    stops: Stop[];
    risk: Risk;
  };
  app: Record<string, string>;
};

function load(locale: string): Messages {
  return JSON.parse(
    readFileSync(join(here, `../messages/${locale}.json`), "utf8"),
  ) as Messages;
}

function collectKeyPaths(value: unknown, prefix = ""): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      collectKeyPaths(item, `${prefix}[]`),
    );
  }

  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      collectKeyPaths(child, prefix ? `${prefix}.${key}` : key),
    );
  }

  return [prefix];
}

describe("i18n messages", () => {
  it("es and en expose the same top-level structure", () => {
    const es = load("es");
    const en = load("en");

    expect(Object.keys(en)).toEqual(Object.keys(es));
    expect(Object.keys(en.layout)).toEqual(Object.keys(es.layout));
    expect(Object.keys(en.home.hero)).toEqual(Object.keys(es.home.hero));
    expect(Object.keys(en.app)).toEqual(Object.keys(es.app));
  });

  it("es and en expose the same stops with the same fields", () => {
    const es = load("es");
    const en = load("en");

    expect(en.home.stops).toHaveLength(es.home.stops.length);
    expect(en.home.stops.map((stop) => stop.id)).toEqual(
      es.home.stops.map((stop) => stop.id),
    );

    en.home.stops.forEach((stop, index) => {
      const source = es.home.stops[index];
      expect(Object.keys(stop)).toEqual(Object.keys(source));
      expect(stop.tags).toHaveLength(source.tags.length);
      expect(stop.title.length).toBeGreaterThan(0);
      expect(stop.body.length).toBeGreaterThan(0);
    });
  });

  it("es and en expose the same key paths, so no copy is left untranslated", () => {
    const es = load("es");
    const en = load("en");

    expect(collectKeyPaths(en)).toEqual(collectKeyPaths(es));
  });

  it("the risk layer keeps its layers and uncertainty note in both locales", () => {
    const es = load("es");
    const en = load("en");

    expect(Object.keys(en.home.risk)).toEqual(Object.keys(es.home.risk));
    expect(en.home.risk.layers.map((layer) => layer.id)).toEqual(
      es.home.risk.layers.map((layer) => layer.id),
    );
    expect(en.home.risk.uncertainty.length).toBeGreaterThan(0);
    expect(es.home.risk.uncertainty.length).toBeGreaterThan(0);
  });
});
