import { parseCatalogSearch } from "@/lib/catalog/fixtures.mts";
import { fixtureCatalog } from "@/lib/catalog/server";

export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex",
};

export function GET(request: Request) {
  const read = fixtureCatalog();
  if (!read) return new Response(null, { status: 404, headers });
  const query = parseCatalogSearch(new URL(request.url).searchParams);
  if (!query)
    return Response.json(
      { error: "invalid_catalog_query" },
      { status: 400, headers },
    );
  return Response.json(read(query), { headers });
}
