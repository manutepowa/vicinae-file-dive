import { basename, dirname } from "node:path";

/** Shape returned by Vicinae's file index (`FileSearch.search`, same index as `vicinae fs query`). */
export interface IndexedFile {
  path: string;
  category: string;
  mimeType?: string;
}

export interface SearchHit {
  path: string;
  name: string;
  /** Parent folder for display, with the home directory abbreviated as `~`. */
  parent: string;
  isDirectory: boolean;
  /** MIME type reported by the index, if any. */
  mimeType?: string;
}

/** Query function backed by an index; injectable so tests can simulate slow responses. */
export type SearchBackend = (query: string, limit: number) => Promise<IndexedFile[]>;

export const SEARCH_LIMIT = 100;

export function displayPath(path: string, home: string): string {
  if (!home) return path;
  if (path === home) return "~";
  if (path.startsWith(home.endsWith("/") ? home : `${home}/`)) return `~${path.slice(home.replace(/\/$/, "").length)}`;
  return path;
}

export function toSearchHit(file: IndexedFile, home: string): SearchHit {
  return {
    path: file.path,
    name: basename(file.path) || file.path,
    parent: displayPath(dirname(file.path), home),
    isDirectory: file.category.toLowerCase() === "directory",
    mimeType: file.mimeType,
  };
}
