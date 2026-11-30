import { productChangedV1 } from "@retrosoc/contracts";

export function catalogScopeForEvent(payload: unknown) {
  const { market, productId } = productChangedV1.parse(payload);
  return { lang: "en", market, productId } as const;
}
