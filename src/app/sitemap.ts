import type { MetadataRoute } from "next";
import { indexableOrigin } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = indexableOrigin();
  return origin ? [{ url: origin + "/en" }] : [];
}
