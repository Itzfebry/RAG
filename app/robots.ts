import type { MetadataRoute } from "next";

const SITE_URL = "https://www.itzai.site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/chat"],
        disallow: ["/admin", "/admin/", "/login", "/api/", "/v1/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
