import type { MetadataRoute } from "next";

import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(
    routing.locales.map((locale) => [
      locale,
      `${SITE_URL}${getPathname({ href: "/", locale })}`,
    ]),
  );

  return routing.locales.map((locale) => ({
    url: `${SITE_URL}${getPathname({ href: "/", locale })}`,
    lastModified: new Date(),
    changeFrequency: "monthly",
    priority: locale === routing.defaultLocale ? 1 : 0.8,
    alternates: {
      languages: {
        ...languages,
        "x-default": `${SITE_URL}${getPathname({
          href: "/",
          locale: routing.defaultLocale,
        })}`,
      },
    },
  }));
}
