import type { MetadataRoute } from "next";
import { BUSINESS } from "@/lib/config";

// Keep crawlers out of staff pages, APIs and per-customer pages.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/kitchen", "/api/", "/checkout", "/orders", "/login"],
    },
    sitemap: `${BUSINESS.siteUrl}/sitemap.xml`,
  };
}
