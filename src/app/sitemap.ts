import type { MetadataRoute } from "next";
import { catalog } from "@/lib/catalog";
import { publicPaths } from "@/lib/public-routes";
import { sitePolicy } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const { production, origin } = sitePolicy();
  if (!production || !origin) return [];
  return publicPaths(catalog).map((path) => ({
    url: new URL(path, origin).href,
  }));
}
