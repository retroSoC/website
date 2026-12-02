import { createSearchAPI } from "fumadocs-core/search/server";
import { byId, catalog } from "@/lib/catalog";
import { source } from "@/lib/source";

export const { GET } = createSearchAPI("advanced", {
  indexes: async () => {
    const pages = source.getPages().map((page) => ({
      id: page.url,
      url: page.url,
      title: page.data.title,
      description: page.data.description,
      structuredData: page.data.structuredData,
    }));
    const books = catalog.publications.map((book) => {
      const chip = byId(catalog.chips, book.chipId);
      const revisions = catalog.boards
        .filter((board) => board.chipId === chip.id)
        .map((board) => board.title + " " + board.revision);
      const description = [
        chip.title,
        book.revision,
        book.sourceRevision,
        ...revisions,
        "Edition " + book.edition,
        book.format,
        book.status,
      ].join(" · ");
      return {
        id: book.id,
        url: "/en/downloads#" + book.slug,
        title: book.title,
        description,
        structuredData: {
          headings: [],
          contents: [{ heading: undefined, content: description }],
        },
      };
    });
    return [...pages, ...books];
  },
});
