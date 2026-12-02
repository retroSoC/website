import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import process from "node:process";
import GithubSlugger from "github-slugger";
import { toString } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";

import { publicPaths } from "../src/lib/public-routes.ts";
import { designCatalog } from "../src/lib/design-data.ts";

const websitePaths = new Set([
  ...publicPaths(designCatalog),
  ...designCatalog.files.map((file) => "/resources/" + file.filename),
]);
const downloadAnchors = new Set(
  [...designCatalog.publications, ...designCatalog.software].map(
    (record) => record.slug,
  ),
);

const files = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8" },
)
  .split("\0")
  .filter((path) => /\.mdx?$/i.test(path) && existsSync(path));
const docs = new Map();
const parser = unified().use(remarkParse).use(remarkGfm);
for (const file of files) {
  const slugger = new GithubSlugger();
  const anchors = new Set();
  const links = [];
  const tree = parser.parse(readFileSync(file, "utf8"));
  visit(tree, (node) => {
    if (node.type === "heading") anchors.add(slugger.slug(toString(node)));
    if (node.type === "html") {
      for (const match of node.value.matchAll(
        /\b(?:id|name)=["']([^"']+)["']/gi,
      ))
        anchors.add(match[1]);
    }
    if (["link", "image", "definition"].includes(node.type))
      links.push({ url: node.url, line: node.position.start.line });
  });
  docs.set(resolve(file), { anchors, links });
}

let errors = 0;
let count = 0;
for (const [file, doc] of docs) {
  for (const { url, line } of doc.links) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) continue;
    count++;
    const [href, fragment] = url.split("#", 2);
    const path = decodeURIComponent(href.split("?")[0]);
    const publicMdx = relative(process.cwd(), file)
      .split(sep)
      .join("/")
      .startsWith("content/docs/en/");
    if (publicMdx && path.startsWith("/")) {
      let valid = websitePaths.has(path);
      if (fragment && path.startsWith("/en/docs")) {
        const slug =
          path.slice("/en/docs".length).replace(/^\//, "") || "index";
        valid &&= docs
          .get(resolve("content/docs/en", slug + ".mdx"))
          ?.anchors.has(decodeURIComponent(fragment));
      } else if (fragment) {
        valid &&=
          path === "/en/downloads" &&
          downloadAnchors.has(decodeURIComponent(fragment));
      }
      if (!valid) {
        console.error(
          relative(process.cwd(), file) +
            ":" +
            line +
            ": unresolved website link " +
            url,
        );
        errors++;
      }
      continue;
    }
    const target = path ? resolve(dirname(file), path) : file;
    if (
      !existsSync(target) ||
      (fragment &&
        docs.has(target) &&
        !docs.get(target).anchors.has(decodeURIComponent(fragment)))
    ) {
      console.error(
        `${relative(process.cwd(), file)}:${line}: unresolved link ${url}`,
      );
      errors++;
    }
  }
}
console.log(`Checked ${count} local Markdown links in ${docs.size} documents.`);
process.exitCode = errors ? 1 : 0;
