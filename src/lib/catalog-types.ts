export type Editorial =
  | { provenance: "fake data"; owner: string; replaceWith: string }
  | { provenance: "approved"; owner: string; source: string; revision: string };

export interface Entry {
  id: string;
  slug: string;
  title: string;
  editorial: Editorial;
}
export interface Chip extends Entry {
  family: string;
  generation: string;
  configuration: string;
  cores: string;
  sram: string;
  clock: string;
  summary: string;
}
export interface Guide extends Entry {
  chipId: string;
}
export interface Board extends Entry {
  chipId: string;
  guideId: string;
  revision: string;
  summary: string;
  interfaces: string;
  profileAsset: string;
  purchaseUrl?: string;
  image?: { url: string; alt: string; credit: string };
}
export interface ResourceFile extends Entry {
  filename: string;
  mediaType: string;
  body: string;
  license: string;
}
export interface Publication extends Entry {
  chipId: string;
  edition: string;
  revision: string;
  sourceRevision: string;
  format: string;
  status: string;
  assetId: string;
}
export interface Software extends Entry {
  version: string;
  platform: string;
  license: string;
  chipIds: string[];
  boardIds: string[];
  assetIds: string[];
  guideId: string;
  workflow?: { command: string; output: string };
}
export interface Showcase extends Entry {
  boardId: string;
  softwareId: string;
  credit: string;
  summary: string;
  steps: string[];
}
export interface Catalog {
  chips: Chip[];
  boards: Board[];
  guides: Guide[];
  files: ResourceFile[];
  publications: Publication[];
  software: Software[];
  showcases: Showcase[];
}
