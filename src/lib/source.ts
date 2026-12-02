import { loader } from "fumadocs-core/source";
import { defineDocs } from "fumadocs-mdx/macro";
import { catalog } from "./catalog";

const docs = defineDocs({ dir: "content/docs/en" });
const collection = docs.toFumadocsSource();
const paths = new Set([
  "index.mdx",
  ...catalog.guides.map((guide) => guide.slug + ".mdx"),
]);
export const source = loader({
  baseUrl: "/en/docs",
  source: { files: collection.files.filter((file) => paths.has(file.path)) },
});
for (const guide of catalog.guides) {
  const page = source.getPage([guide.slug]);
  if (page?.data.title !== guide.title)
    throw new Error("Missing or mismatched MDX guide: " + guide.slug);
}
