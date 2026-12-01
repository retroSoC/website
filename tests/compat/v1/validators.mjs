import { z } from "zod-v1-baseline";

// Runtime schemas from packages/contracts/src/index.ts at the accepted PR #3
// merge, e06e82d07acc6de4b7b594ed6477d9bc83a9fa54. The test-only alias pins
// its Zod 4.6.7 runtime independently of the live contracts package.

const market = z.enum(["us", "sg"]);
const marketCurrencies = { us: "USD", sg: "SGD" };
const catalogQuery = z.object({ lang: z.literal("en"), market });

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
  .extend({ version: z.literal(1), items: z.array(item) })
  .refine(
    (catalog) =>
      catalog.items.every(
        (entry) => entry.price.currency === marketCurrencies[catalog.market],
      ),
    { message: "Prices must use the selected market currency" },
  );

export const productChangedV1 = z.object({
  type: z.literal("catalog.product.changed"),
  version: z.literal(1),
  eventId: z.string().min(1),
  productId: z.string().min(1),
  market,
  occurredAt: z.iso.datetime({ offset: true }),
});
