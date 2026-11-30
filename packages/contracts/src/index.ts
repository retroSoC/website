import { z } from "zod";

export const market = z.enum(["us", "sg"]);
export const marketCurrencies = { us: "USD", sg: "SGD" } as const;
export const catalogQuery = z.object({ lang: z.literal("en"), market });
export type Market = z.infer<typeof market>;
export type CatalogQuery = z.infer<typeof catalogQuery>;

const item = z.object({
  productId: z.string().min(1),
  sku: z.string().min(1),
  title: z.string().min(1),
  price: z.object({
    amount: z.string().regex(/^(0|[1-9]\d*)\.\d{2}$/),
    currency: z.enum(["USD", "SGD"]),
  }),
  available: z.boolean(),
});

export const catalogV1 = catalogQuery
  .extend({
    version: z.literal(1),
    items: z.array(item),
  })
  .refine(
    (catalog) =>
      catalog.items.every(
        (entry) => entry.price.currency === marketCurrencies[catalog.market],
      ),
    {
      message: "Prices must use the selected market currency",
    },
  );
export type CatalogV1 = z.infer<typeof catalogV1>;

export const productChangedV1 = z.object({
  type: z.literal("catalog.product.changed"),
  version: z.literal(1),
  eventId: z.string().min(1),
  productId: z.string().min(1),
  market,
  occurredAt: z.iso.datetime({ offset: true }),
});
export type ProductChangedV1 = z.infer<typeof productChangedV1>;
