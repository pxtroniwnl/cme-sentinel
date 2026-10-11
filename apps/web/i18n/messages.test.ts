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

type Messages = {
  metadata: Record<string, string>;
  layout: Record<string, string>;
  home: {
    hero: Record<string, string>;
    stops: Stop[];
  };
};

function load(locale: string): Messages {
  return JSON.parse(
    readFileSync(join(here, `../messages/${locale}.json`), "utf8"),
  ) as Messages;
}

describe("i18n messages", () => {
  it("es and en expose the same top-level structure", () => {
    const es = load("es");
    const en = load("en");

    expect(Object.keys(en)).toEqual(Object.keys(es));
    expect(Object.keys(en.layout)).toEqual(Object.keys(es.layout));
    expect(Object.keys(en.home.hero)).toEqual(Object.keys(es.home.hero));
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
});
