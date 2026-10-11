import { expect, test, type Page } from "@playwright/test";

const ES_H1 = "Eyecciones solares, satélites en riesgo";
const EN_H1 = "Solar ejections, satellites at risk";

async function alternateLinks(page: Page) {
  return page
    .locator('head link[rel="alternate"][hreflang]')
    .evaluateAll((nodes) =>
      nodes.map((node) => ({
        hreflang: node.getAttribute("hreflang"),
        path: new URL(
          node.getAttribute("href") ?? "",
          "http://127.0.0.1:3000",
        ).pathname,
      })),
    );
}

async function canonicalPath(page: Page) {
  const href = await page
    .locator('head link[rel="canonical"]')
    .getAttribute("href");
  expect(href).not.toBeNull();
  return new URL(href as string, "http://127.0.0.1:3000").pathname;
}

test("home renders the hero, the physics chain sections and the risk layer in Spanish", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: ES_H1 })).toBeVisible();
  await expect(
    page.getByText("Investigación CME → efecto satelital"),
  ).toBeVisible();
  await expect(page.locator("#stop-sol")).toBeVisible();
  await expect(page.locator("#stop-impacto")).toBeVisible();
  await expect(page.locator("#stop-proyecto")).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: "Reconstruimos lo que pasó, y sumamos el riesgo",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Dos caminos, una misma tormenta" }),
  ).toBeVisible();
  await expect(page.locator("#risk").getByText("Vía orbital", { exact: true })).toBeVisible();
});

test("home exposes a single CTA and it leads to the app route", async ({
  page,
}) => {
  await page.goto("/");

  const cta = page.getByRole("link", { name: "Entrar a la app" });
  await expect(cta).toBeVisible();
  await expect(page.locator("main a")).toHaveCount(1);
  await expect(cta).toHaveAttribute("href", "/app");

  await cta.click();

  await expect(page).toHaveURL(/\/app$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "La app se está construyendo" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Volver a la landing" })).toBeVisible();
});

test("the English home exposes the same single CTA pointing at /en/app", async ({
  page,
}) => {
  await page.goto("/en");

  const cta = page.getByRole("link", { name: "Enter the app" });
  await expect(cta).toBeVisible();
  await expect(page.locator("main a")).toHaveCount(1);
  await expect(cta).toHaveAttribute("href", "/en/app");

  await expect(page.getByRole("heading", { level: 1, name: EN_H1 })).toBeVisible();
  await expect(page.locator("#stop-sol")).toBeVisible();
});

test("locale switch navigates to English and back to Spanish", async ({
  page,
}) => {
  await page.goto("/es");

  await page
    .getByRole("button", { name: "Switch language to English" })
    .click();

  await expect(page).toHaveURL(/\/en$/);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: EN_H1,
    }),
  ).toBeVisible();
  await expect(
    page.getByText("CME → satellite effects research"),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Switch language to Español" })
    .click();

  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: ES_H1,
    }),
  ).toBeVisible();
});

test("hreflang alternates are correct in both directions on both locales", async ({
  page,
}) => {
  await page.goto("/");

  expect(await alternateLinks(page)).toEqual([
    { hreflang: "es", path: "/" },
    { hreflang: "en", path: "/en" },
    { hreflang: "x-default", path: "/" },
  ]);
  expect(await canonicalPath(page)).toBe("/");

  await page.goto("/en");

  expect(await alternateLinks(page)).toEqual([
    { hreflang: "es", path: "/" },
    { hreflang: "en", path: "/en" },
    { hreflang: "x-default", path: "/" },
  ]);
  expect(await canonicalPath(page)).toBe("/en");
});

test("the landing issues no /api requests, so it renders with the backend down", async ({
  page,
}) => {
  const apiCalls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api")) {
      apiCalls.push(request.url());
    }
  });

  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: ES_H1 }),
  ).toBeVisible();

  await page.goto("/en");
  await expect(
    page.getByRole("heading", { level: 1, name: EN_H1 }),
  ).toBeVisible();

  expect(apiCalls).toEqual([]);
});
