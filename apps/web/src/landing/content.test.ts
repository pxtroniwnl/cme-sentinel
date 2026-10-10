import { describe, expect, it } from "vitest";

import {
  APP_HREF,
  BRAND,
  REVEAL_WORD_OPACITY,
  SCROLL_VH_PER_STOP,
  SOLAR_CYCLE_BADGE,
  SPEED_LABELS,
  STOPS,
  TAGLINE,
  TAGLINE_AFTER_STOP,
  escapeHtml,
  renderControlsHtml,
  renderStopsHtml,
  renderTaglineHtml,
  renderTopBarHtml,
} from "./content";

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

describe("escapeHtml", () => {
  it("neutralises the characters that break out of text content", () => {
    expect(escapeHtml('<script>"x"&y</script>')).toBe(
      "&lt;script&gt;&quot;x&quot;&amp;y&lt;/script&gt;",
    );
  });

  it("leaves accents and punctuation alone", () => {
    expect(escapeHtml("satélites ≤ −50 nT · CME")).toBe("satélites ≤ −50 nT · CME");
  });
});

describe("renderStopsHtml attribute safety", () => {
  it("escapes quotes in attributes, not only in text", () => {
    // El id va por `escapeAttr`: sin las comillas simples escapadas un id
    // hostil cerraria el atributo `data-stop` y romperia el markup.
    const html = renderStopsHtml([
      { id: "x' onclick='alert(1)", eyebrow: "e", title: "t", body: "b" },
    ]);
    expect(html).toContain("&#39;");
    expect(html).not.toContain("onclick='alert(1)'");
  });
});

describe("renderStopsHtml", () => {
  const html = renderStopsHtml();

  it("renders one section per stop plus the tagline section", () => {
    expect(html.match(/<section/g) ?? []).toHaveLength(STOPS.length + 1);
  });

  it("sizes each section to the scroll budget", () => {
    expect(html.match(/min-height:140vh/g) ?? []).toHaveLength(STOPS.length + 1);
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

  it("escapes the copy instead of trusting it", () => {
    const hostile = [
      {
        id: "x",
        eyebrow: '"><script>',
        title: "t",
        body: "b",
        tags: ['"onmouseover=alert(1)'],
      },
    ];
    const rendered = renderStopsHtml(hostile);
    expect(rendered).not.toContain("<script>");
    expect(rendered).toContain("&quot;&gt;&lt;script&gt;");
  });
});

describe("B11 tagline reveal", () => {
  it("states the benefit in at least two lines worth of words", () => {
    expect(TAGLINE).toBe(
      "El Sol respira plasma. La Tierra sostiene satélites. CME Sentinel une la física con el riesgo orbital.",
    );
    // Tres frases, 17 palabras: de sobra para dos lineas de type grande.
    expect(TAGLINE.split(/\s+/)).toHaveLength(17);
    expect(TAGLINE.match(/\./g) ?? []).toHaveLength(3);
    expect(TAGLINE).not.toContain("-");
  });

  it("wraps every word in its own indexed span", () => {
    const html = renderTaglineHtml();
    const words = TAGLINE.split(/\s+/).filter(Boolean);
    const spans = html.match(/<span class="reveal-word" data-idx="\d+">[^<]*<\/span>/g) ?? [];

    expect(spans).toHaveLength(words.length);
    spans.forEach((span, idx) => {
      expect(span).toContain(`data-idx="${idx}"`);
      expect(span).toContain(words[idx]);
    });
  });

  it("keeps the plain sentence as the accessible name", () => {
    expect(renderTaglineHtml()).toContain(`aria-label="${TAGLINE}"`);
  });

  it("starts the words in the muted 25 to 35 percent band of B11", () => {
    expect(REVEAL_WORD_OPACITY).toBeGreaterThanOrEqual(0.25);
    expect(REVEAL_WORD_OPACITY).toBeLessThanOrEqual(0.35);
  });

  it("is its own section with the same scroll budget as a stop", () => {
    const html = renderTaglineHtml();
    expect(html).toContain('data-stop="tagline"');
    expect(html).toContain(`min-height:${SCROLL_VH_PER_STOP}vh`);
    expect(html).not.toContain("<a ");
  });

  it("sits in the middle of the argument, after the storm stop", () => {
    expect(TAGLINE_AFTER_STOP).toBe("impacto");
    const html = renderStopsHtml();
    const ids = [...html.matchAll(/data-stop="([a-z]+)"/g)].map((match) => match[1]);
    expect(ids).toEqual([
      "sol",
      "viaje",
      "impacto",
      "tagline",
      "orbital",
      "electronica",
      "tierra",
      "cta",
    ]);
    // Ni pegado al hero (seria el segundo) ni al final.
    expect(ids.indexOf("tagline")).toBe(3);
  });

  it("escapes a hostile tagline", () => {
    const html = renderTaglineHtml('<img src=x onerror="alert(1)"> hola');
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });
});

describe("renderTopBarHtml", () => {
  const html = renderTopBarHtml();

  it("is a detached glass pill with semantic banner markup", () => {
    expect(html).toContain('<header class="landing-topbar glass-pill">');
  });

  it("shows the brand and the solar cycle badge", () => {
    expect(html).toContain(BRAND);
    expect(html).toContain(SOLAR_CYCLE_BADGE);
    expect(SOLAR_CYCLE_BADGE).toContain("Ciclo solar 25");
  });

  it("links to the app", () => {
    expect(html).toContain(`href="${APP_HREF}"`);
  });

  it("does not steal the single primary CTA with a filled accent button", () => {
    // El acento queda para el CTA de copy: el link del nav es fantasma.
    expect(html).not.toContain("landing-cta");
    expect(html).not.toContain("background: var(--cme-accent)");
  });
});

describe("renderControlsHtml", () => {
  const html = renderControlsHtml();

  it("wraps the bar in a labelled glass panel", () => {
    expect(html).toContain('class="landing-controls glass-panel"');
    expect(html).toContain('role="group"');
    expect(html).toContain("Controles del recorrido");
  });

  it("carries a play/pause toggle", () => {
    expect(html).toContain('data-autoscroll="toggle"');
    expect(html).toContain('data-autoscroll-icon="play"');
    expect(html).toContain("Reproducir recorrido");
    expect(html).toContain('aria-pressed="false"');
  });

  it("carries one button per speed factor, with 1× preselected", () => {
    expect(html.match(/data-speed="/g) ?? []).toHaveLength(3);
    expect(html).toContain('data-speed="1" aria-pressed="true"');
    expect(html).toContain('data-speed="1.5"');
    expect(html).toContain('data-speed="2"');
    expect(SPEED_LABELS[1]).toBe("1×");
    expect(SPEED_LABELS[1.5]).toBe("1.5×");
    expect(SPEED_LABELS[2]).toBe("2×");
  });

  it("carries one skip button per stop, keyed by id and not by index", () => {
    const jumps = html.match(/data-jump-stop="([a-z]+)"/g) ?? [];
    expect(jumps).toHaveLength(STOPS.length);
    for (const stop of STOPS) {
      expect(html).toContain(`data-jump-stop="${stop.id}"`);
      expect(html).toContain(stop.eyebrow);
    }
    // La seccion de tagline no es una parada de copy: no lleva boton de salto.
    expect(html).not.toContain('data-jump-stop="tagline"');
  });

  it("has no dead links and no placeholder hashes", () => {
    expect(html).not.toContain('href="#"');
    expect(html).not.toContain("undefined");
  });
});