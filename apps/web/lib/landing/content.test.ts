import { describe, expect, it } from "vitest";

import { APP_HREF, SCROLL_VH_PER_STOP, STOPS, renderStopsHtml } from "./content";

describe("STOPS", () => {
  it("has the seven narrative stops", () => {
    expect(STOPS).toHaveLength(7);
    expect(STOPS.map((s) => s.id)).toEqual([
      "sol",
      "viaje",
      "impacto",
      "orbital",
      "electronica",
      "tierra",
      "cta",
    ]);
  });

  it("gives every stop a non-empty id, eyebrow, title and body", () => {
    for (const stop of STOPS) {
      expect(stop.id.trim()).not.toBe("");
      expect(stop.eyebrow.trim()).not.toBe("");
      expect(stop.title.trim()).not.toBe("");
      expect(stop.body.trim()).not.toBe("");
    }
  });

  it("carries exactly one CTA and it points at the app", () => {
    const withCta = STOPS.filter((s) => s.cta);
    expect(withCta).toHaveLength(1);
    expect(APP_HREF).toBe("/app");
    expect(withCta[0].cta?.href).toBe(APP_HREF);
    expect(withCta[0].id).toBe("cta");
  });

  it("keeps the scroll budget at 140 vh per stop", () => {
    expect(SCROLL_VH_PER_STOP).toBe(140);
  });

  it("does not promise real-time data", () => {
    const cta = STOPS.find((s) => s.id === "cta");
    expect(cta?.body.toLowerCase()).toContain("tiempo real");
  });
});

describe("renderStopsHtml", () => {
  const html = renderStopsHtml();

  it("renders one section per stop", () => {
    expect(html.match(/<section/g) ?? []).toHaveLength(STOPS.length);
  });

  it("sizes each section to the scroll budget", () => {
    expect(html).toContain(`min-height:${SCROLL_VH_PER_STOP}vh`);
  });

  it("renders exactly one anchor and it targets the app", () => {
    expect(html.match(/<a /g) ?? []).toHaveLength(1);
    expect(html).toContain(`href="${APP_HREF}"`);
  });

  it("uses the project panel class for copy blocks", () => {
    expect(html).toContain("cme-panel");
  });

  it("avoids the low-contrast slate steps that fail AA at 12px", () => {
    expect(html).not.toContain("slate-500");
    expect(html).not.toContain("slate-600");
  });

  it("includes every stop title", () => {
    for (const stop of STOPS) {
      expect(html).toContain(stop.title);
    }
  });
});