import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { catalogQuery, market } from "@retrosoc/contracts";
import { fixtureCatalog } from "@/lib/catalog/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Fixture catalog",
  robots: { index: false, follow: false },
};

const markets = { us: "United States", sg: "Singapore" } as const;

export default async function FixtureCatalogPage({
  searchParams,
}: PageProps<"/[lang]/preview/catalog">) {
  const read = fixtureCatalog();
  if (!read) notFound();
  const search = await searchParams;
  const query = catalogQuery.safeParse({
    lang: "en",
    market: search.market ?? "us",
  });
  if (!query.success) notFound();
  const catalog = read(query.data);

  return (
    <>
      <header className="site-header">
        <nav aria-label="Main navigation" className="site-shell nav-bar">
          <Link className="wordmark" href="/en">
            retroSoC
          </Link>
          <Link href="/en/docs">Documentation</Link>
        </nav>
      </header>
      <main className="site-shell py-14 sm:py-20">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-6xl">
          Fixture catalog
        </h1>
        <p className="mt-4 text-muted-foreground">
          Sample prices and availability for development.
        </p>
        <nav aria-label="Test market" className="my-8 flex gap-1">
          {market.options.map((code) => (
            <Link
              key={code}
              href={`/en/preview/catalog?market=${code}`}
              aria-current={code === catalog.market ? "page" : undefined}
              className="rounded-full px-4 py-2 text-sm aria-[current=page]:bg-foreground aria-[current=page]:text-background hover:underline"
            >
              {markets[code]}
            </Link>
          ))}
        </nav>
        <ul className="max-w-3xl divide-y divide-border border-y border-border">
          {catalog.items.map((item) => (
            <li
              key={item.sku}
              className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 py-5"
            >
              <div>
                <h2 className="text-lg font-semibold">{item.title}</h2>
                <p className="text-sm text-muted-foreground">{item.sku}</p>
              </div>
              <div>
                <p className="font-medium tabular-nums">
                  {item.price.currency + " " + item.price.amount}
                </p>
                <p className="text-sm text-muted-foreground">
                  {item.available ? "Available" : "Out of stock"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
