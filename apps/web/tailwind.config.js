/** Curva de cinematica (B7): masa y resorte, nunca transicion default. */
const cmeEase = "cubic-bezier(0.32, 0.72, 0, 1)";

/** Tokens espejo de `:root` en src/styles.css. La fuente de verdad es el CSS. */
const cmeColors = {
  bg: "#000000",
  surface: "#070b14",
  raised: "#0b1120",
  elevated: "#0f1729",
  line: "rgba(255, 255, 255, 0.08)",
  "line-strong": "rgba(255, 255, 255, 0.16)",
  text: "#e6eaf2",
  muted: "#9aa6b9",
  faint: "#6f809c",
  accent: "#f97316",
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./landing.html", "./src/**/*.{ts,html}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Geist Variable", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["Geist Mono Variable", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        cme: cmeColors,
      },
      // B4: un `border` sin sufijo ya usa el hairline uniforme de 1px.
      borderColor: {
        DEFAULT: cmeColors.line,
      },
      // B5: el unico gradiente permitido vive en el texto, nunca en el fondo.
      backgroundImage: {
        "gradient-hero": "linear-gradient(to right, #ffffff 0%, #9b9b9b 100%)",
      },
      transitionTimingFunction: {
        fluid: cmeEase,
      },
      transitionDuration: {
        reveal: "700ms",
      },
      maxWidth: {
        hero: "680px",
      },
    },
  },
  plugins: [],
};
