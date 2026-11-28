import { closeMainWindow, FileSearch, getDefaultApplication, open, showToast, Toast } from "@vicinae/api";
import { listDirectory, type DirResult } from "./lib/directory";
import { loadPreview, type FilePreview } from "./lib/preview";
import type { IndexedFile, SearchBackend } from "./lib/search";
import { homedir } from "node:os";

/**
 * Side effects used by the views. Passed explicitly as props (not React context) because
 * views pushed on Vicinae's navigation stack are rendered outside the command's own tree.
 */
export interface Services {
  search: SearchBackend;
  listDirectory: (path: string) => Promise<DirResult>;
  /** Opens a file or folder with its default application (folders: the file manager). */
  openFile: (path: string) => Promise<void>;
  /** Detail pane data for one entry; `mimeHint` comes from Vicinae's index when available. */
  loadPreview: (path: string, mimeHint?: string) => Promise<FilePreview>;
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
      title: "No se pudo abrir",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

const home = homedir();

export const defaultServices: Services = {
  search: searchVicinaeIndex,
  listDirectory,
  openFile: openWithDefaultApp,
  loadPreview: (path, mimeHint) =>
    loadPreview(path, { home, mimeHint, appName: async (p) => (await getDefaultApplication(p)).name }),
  home,
  searchDelayMs: 120,
};
