import type { Metadata } from "next";
import { catalog } from "./catalog";
import { publicPaths } from "./public-routes";
import { sitePolicy } from "./site";

const publishedPaths = new Set(publicPaths(catalog));
export function pageMetadata(
  path: string,
  title: string,
  description: string,
): Metadata {
  const { production, origin } = sitePolicy();
  const published = production && origin && publishedPaths.has(path);
  const url = published ? new URL(path, origin).href : undefined;
  return {
    title,
    description,
    alternates: url ? { canonical: url } : undefined,
    robots: published
      ? { index: true, follow: true }
      : { index: false, follow: false },
    openGraph: {
      type: "website",
      siteName: "retroSoC",
      title,
      description,
      url,
      ...(url ? { images: [new URL("/images/wafer.webp", origin).href] } : {}),
    },
    twitter: { card: "summary", title, description },
  };
}
