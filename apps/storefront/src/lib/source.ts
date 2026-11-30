import { loader } from "fumadocs-core/source";
import { defineDocs } from "fumadocs-mdx/macro";

const docs = defineDocs({ dir: "../../content/docs/en" });

export const source = loader({
  baseUrl: "/en/docs",
  source: docs.toFumadocsSource(),
});
