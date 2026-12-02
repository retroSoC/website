import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { catalog } from "@/lib/catalog";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/media/[slug]">,
) {
  const { slug } = await params;
  if (
    slug !== "field-kit" ||
    !catalog.boards.some((board) => board.image?.url === "/media/field-kit")
  )
    return new Response(null, { status: 404 });
  const bytes = await readFile(
    join(process.cwd(), "src/lib/design-assets/field-kit.webp"),
  );
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
