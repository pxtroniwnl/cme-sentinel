import { expect, test } from "@playwright/test";

test("home renders the hero and the storm chain sections in Spanish", async ({
  page,
}) => {
  await page.goto("/es");

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Eyecciones solares, satélites en riesgo",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Investigación CME → efecto satelital"),
  ).toBeVisible();
  await expect(page.locator("#stop-sol")).toBeVisible();
  await expect(page.locator("#stop-proyecto")).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: "Reconstruimos lo que pasó, y sumamos el riesgo",
    }),
  ).toBeVisible();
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
      name: "Solar ejections, satellites at risk",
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
      name: "Eyecciones solares, satélites en riesgo",
    }),
  ).toBeVisible();
});
