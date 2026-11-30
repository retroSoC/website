import { productChangedV1, type ProductChangedV1 } from "@retrosoc/contracts";

type Change = Pick<ProductChangedV1, "productId" | "market" | "occurredAt"> & {
  namespace: string;
  operationId: string;
};

export function createProductChangedEvent(change: Change): ProductChangedV1 {
  if (!change.namespace || !change.operationId)
    throw new Error("A namespace and stable operation ID are required");
  const eventId = [
    change.namespace,
    change.operationId,
    change.market,
    change.productId,
  ]
    .map(encodeURIComponent)
    .join(":");
  return productChangedV1.parse({
    type: "catalog.product.changed",
    version: 1,
    eventId,
    productId: change.productId,
    market: change.market,
    occurredAt: change.occurredAt,
  });
}
