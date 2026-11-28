import { closeMainWindow, FileSearch, open, showToast, Toast } from "@vicinae/api";
import { listDirectory, type DirResult } from "./lib/directory";
import type { IndexedFile, SearchBackend } from "./lib/search";
import { homedir } from "node:os";

/**
 * Side effects used by the views. Passed explicitly as props (not React context) because
 * views pushed on Vicinae's navigation stack are rendered outside the command's own tree.
 */
export interface Services {
  search: SearchBackend;
  listDirectory: (path: string) => Promise<DirResult>;
  openFile: (path: string) => Promise<void>;
  home: string;
  /** Debounce before querying the index while typing. */
  searchDelayMs: number;
}

/** Reuses Vicinae's own file index through the SDK (no second indexer, no shell). */
const searchVicinaeIndex: SearchBackend = async (query, limit) => {
  const files = await FileSearch.search(query, { limit });
  return files as IndexedFile[];
};

async function openWithDefaultApp(path: string): Promise<void> {
  try {
    await open(path);
    await closeMainWindow();
  } catch (err) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No se pudo abrir el archivo",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

export const defaultServices: Services = {
  search: searchVicinaeIndex,
  listDirectory,
  openFile: openWithDefaultApp,
  home: homedir(),
  searchDelayMs: 120,
};
