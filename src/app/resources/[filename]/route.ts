import { catalog, digest } from "@/lib/catalog";

export function GET(
  _request: Request,
  { params }: RouteContext<"/resources/[filename]">,
) {
  return params.then(({ filename }) => {
    const file = catalog.files.find((item) => item.filename === filename);
    if (!file) return new Response(null, { status: 404 });
    return new Response(file.body, {
      headers: {
        "Content-Type": file.mediaType + "; charset=utf-8",
        "Content-Disposition": 'attachment; filename="' + file.filename + '"',
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
        ETag: '"' + digest(file) + '"',
      },
    });
  });
}
