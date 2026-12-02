import { createHash } from "node:crypto";
import { designCatalog } from "./design-data.ts";
import { httpsUrl, sitePolicy } from "./site.ts";
import type { Catalog, Entry, ResourceFile } from "./catalog-types.ts";

function required(entry: Entry, fields: string[]) {
  if (fields.some((field) => !field?.trim()))
    throw new Error("Missing field on " + entry.id);
}

export function validateCatalog(data: Catalog) {
  const ids = new Set<string>();
  for (const entries of Object.values(data) as Entry[][]) {
    const slugs = new Set<string>();
    for (const entry of entries) {
      required(entry, [
        entry.id,
        entry.slug,
        entry.title,
        entry.editorial.owner,
      ]);
      if (
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug) ||
        slugs.has(entry.slug) ||
        ids.has(entry.id)
      ) {
        throw new Error(
          "Duplicate or invalid catalogue identifier: " + entry.id,
        );
      }
      ids.add(entry.id);
      slugs.add(entry.slug);
      if (entry.editorial.provenance === "fake data")
        required(entry, [entry.editorial.replaceWith]);
      else if (
        !httpsUrl(entry.editorial.source) ||
        !entry.editorial.revision.trim()
      )
        throw new Error("Missing approved source for " + entry.id);
    }
  }

  function linked<T extends Entry>(owner: Entry, entries: T[], id: string): T {
    const value = entries.find((entry) => entry.id === id);
    if (
      !value ||
      (owner.editorial.provenance === "approved" &&
        value.editorial.provenance !== "approved")
    ) {
      throw new Error("Invalid relationship: " + owner.id + " → " + id);
    }
    return value;
  }

  const filenames = new Set<string>();
  for (const file of data.files) {
    required(file, [file.body, file.license, file.mediaType]);
    if (
      !/^[a-z0-9-]+\.[a-z0-9]+$/.test(file.filename) ||
      filenames.has(file.filename)
    )
      throw new Error("Invalid resource filename: " + file.filename);
    filenames.add(file.filename);
  }
  for (const chip of data.chips)
    required(chip, [
      chip.family,
      chip.generation,
      chip.configuration,
      chip.cores,
      chip.sram,
      chip.clock,
      chip.summary,
    ]);
  for (const guide of data.guides) linked(guide, data.chips, guide.chipId);
  for (const board of data.boards) {
    required(board, [board.revision, board.summary, board.interfaces]);
    linked(board, data.chips, board.chipId);
    linked(board, data.files, board.profileAsset);
    if (linked(board, data.guides, board.guideId).chipId !== board.chipId)
      throw new Error("Guide mismatch: " + board.id);
    if (
      board.image &&
      ((!/^\/media\/[a-z0-9-]+$/.test(board.image.url) &&
        !httpsUrl(board.image.url)) ||
        !board.image.alt.trim() ||
        !board.image.credit.trim())
    )
      throw new Error("Invalid board image: " + board.id);
  }
  for (const book of data.publications) {
    required(book, [
      book.edition,
      book.revision,
      book.sourceRevision,
      book.format,
      book.status,
    ]);
    linked(book, data.chips, book.chipId);
    linked(book, data.files, book.assetId);
  }
  for (const tool of data.software) {
    required(tool, [tool.version, tool.platform, tool.license]);
    if (!tool.chipIds.length)
      throw new Error("Missing compatible profile: " + tool.id);
    for (const id of tool.chipIds) linked(tool, data.chips, id);
    for (const id of tool.assetIds) linked(tool, data.files, id);
    for (const id of tool.boardIds) {
      if (!tool.chipIds.includes(linked(tool, data.boards, id).chipId))
        throw new Error("Software mismatch: " + tool.id);
    }
    if (!tool.chipIds.includes(linked(tool, data.guides, tool.guideId).chipId))
      throw new Error("Software guide mismatch: " + tool.id);
  }
  for (const app of data.showcases) {
    required(app, [app.credit, app.summary, ...app.steps]);
    linked(app, data.boards, app.boardId);
    if (
      !app.steps.length ||
      !linked(app, data.software, app.softwareId).boardIds.includes(app.boardId)
    )
      throw new Error("Application mismatch: " + app.id);
  }
}

export function selectCatalog(
  data: Catalog,
  includeFakeData: boolean,
): Catalog {
  function visible<T extends Entry>(entries: T[]) {
    return entries.filter(
      (entry) => includeFakeData || entry.editorial.provenance === "approved",
    );
  }
  return {
    chips: visible(data.chips),
    boards: visible(data.boards),
    publications: visible(data.publications),
    software: visible(data.software),
    guides: visible(data.guides),
    showcases: visible(data.showcases),
    files: visible(data.files),
  };
}

validateCatalog(designCatalog);
export const catalog = selectCatalog(
  designCatalog,
  sitePolicy().includeFakeData,
);

export function byId<T extends Entry>(entries: T[], id: string): T {
  const entry = entries.find((item) => item.id === id);
  if (!entry) throw new Error("Unknown catalogue record: " + id);
  return entry;
}
export function resourceUrl(file: ResourceFile) {
  return "/resources/" + file.filename;
}
export function digest(file: ResourceFile) {
  return createHash("sha256").update(file.body, "utf8").digest("hex");
}
export function guideUrl(id: string) {
  return "/en/docs/" + byId(catalog.guides, id).slug;
}
