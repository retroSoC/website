import type { MetadataRoute } from "next";
import { indexableOrigin } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const origin = indexableOrigin();
  if (!origin) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: origin + "/sitemap.xml",
  };
}
