import type { MetadataRoute } from "next";
import { sitePolicy } from "@/lib/site";
export default function robots(): MetadataRoute.Robots {
  const { production, origin } = sitePolicy();
  if (!production || !origin)
    return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/auth/",
        "/api/",
        "/en/account",
        "/en/login",
        "/en/signup",
        "/en/forgot-password",
        "/en/update-password",
      ],
    },
    sitemap: origin + "/sitemap.xml",
  };
}
