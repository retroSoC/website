import type { Catalog } from "./catalog-types";

export function publishedSections(data: Catalog) {
  return [
    {
      href: "/en/chips",
      title: "Chips",
      primary: true,
      available: data.chips.length > 0,
    },
    {
      href: "/en/products",
      title: "Boards",
      primary: true,
      available: data.boards.length > 0,
    },
    {
      href: "/en/docs",
      title: "Documentation",
      primary: true,
      available: true,
    },
    {
      href: "/en/tools/retro",
      title: "Tools",
      primary: false,
      available: data.software.some((tool) => tool.id === "retro"),
    },
    {
      href: "/en/downloads",
      title: "Downloads",
      primary: true,
      available: data.files.length > 0 || data.software.length > 0,
    },
    {
      href: "/en/showcase",
      title: "Showcase",
      primary: false,
      available: data.showcases.length > 0,
    },
    { href: "/en/support", title: "Support", primary: false, available: true },
    { href: "/en/about", title: "About", primary: false, available: true },
  ].filter((section) => section.available);
}

export function publicPaths(data: Catalog) {
  return [
    "/en",
    ...publishedSections(data).map((page) => page.href),
    ...data.guides.map((page) => "/en/docs/" + page.slug),
    ...data.chips.map((chip) => "/en/chips/" + chip.slug),
    ...data.boards.map((board) => "/en/products/" + board.slug),
    ...data.showcases.map((app) => "/en/showcase/" + app.slug),
  ];
}
