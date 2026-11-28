import type { MetadataRoute } from "next";
import { BUSINESS } from "@/lib/config";

// Public pages only; staff, checkout and account pages are excluded (see robots.ts).
const PUBLIC_PATHS = [
  "",
  "/menu",
  "/biryani",
  "/catering",
  "/about",
  "/contact",
  "/delivery-policy",
  "/refund-policy",
  "/privacy",
  "/terms",
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.map((path) => ({ url: `${BUSINESS.siteUrl}${path}` }));
}
