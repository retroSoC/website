import {
  catalogQuery,
  catalogV1,
  marketCurrencies,
  type CatalogQuery,
  type CatalogV1,
} from "@retrosoc/contracts";

export function parseCatalogSearch(
  params: URLSearchParams,
): CatalogQuery | null {
  if (params.size !== 2) return null;
  const result = catalogQuery.safeParse({
    lang: params.get("lang"),
    market: params.get("market"),
  });
  return result.success ? result.data : null;
}

const items = [
  {
    key: "board",
    sku: "FIX-BOARD-01",
    title: "Sample development board",
    prices: { us: "49.00", sg: "69.00" },
    available: true,
  },
  {
    key: "cable",
    sku: "FIX-CABLE-01",
    title: "Sample cable kit",
    prices: { us: "8.50", sg: "12.00" },
    available: false,
  },
] as const;

export function createFixtureReader(namespace: string) {
  return (query: CatalogQuery): CatalogV1 =>
    catalogV1.parse({
      version: 1,
      ...query,
      items: items.map((item) => ({
        productId: namespace + ":" + item.key,
        sku: item.sku,
        title: item.title,
        price: {
          amount: item.prices[query.market],
          currency: marketCurrencies[query.market],
        },
        available: item.available,
      })),
    });
}
