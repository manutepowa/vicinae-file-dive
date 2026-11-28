import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";

export interface DirEntry {
  name: string;
  path: string;
  isDirectory: boolean;
}

export interface DirError {
  code: string;
  message: string;
}

export type DirResult = { ok: true; entries: DirEntry[] } | { ok: false; error: DirError };

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Folders first, then files; natural, case-insensitive order by name inside each group. */
export function sortEntries(entries: DirEntry[]): DirEntry[] {
  return [...entries].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return collator.compare(a.name, b.name) || a.name.localeCompare(b.name);
  });
}

function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Local filter over the children of the current folder only (never a global search). */
export function filterEntries(entries: DirEntry[], filter: string): DirEntry[] {
  const needle = normalize(filter.trim());
  if (!needle) return entries;
  return entries.filter((e) => normalize(e.name).includes(needle));
}

export function describeError(err: unknown): DirError {
  const code = (err as NodeJS.ErrnoException)?.code ?? "UNKNOWN";
  switch (code) {
    case "ENOENT":
      return { code, message: "La carpeta ya no existe." };
    case "EACCES":
    case "EPERM":
      return { code, message: "No tienes permiso para leer esta carpeta." };
    case "ENOTDIR":
      return { code, message: "La ruta ya no es una carpeta." };
    default:
      return { code, message: (err as Error)?.message ?? String(err) };
  }
}

/** Immediate, non-hidden children of `dir`, read straight from the file system. */
export async function listDirectory(dir: string): Promise<DirResult> {
  try {
    const dirents = await readdir(dir, { withFileTypes: true });
    const entries = await Promise.all(
      dirents
        .filter((d) => !d.name.startsWith("."))
        .map(async (d): Promise<DirEntry> => {
          const path = join(dir, d.name);
          let isDirectory = d.isDirectory();
          if (d.isSymbolicLink()) {
            // Follow symlinks so a link to a folder can be entered; broken links stay files.
            isDirectory = await stat(path).then(
              (s) => s.isDirectory(),
              () => false,
            );
          }
          return { name: d.name, path, isDirectory };
        }),
    );
    return { ok: true, entries: sortEntries(entries) };
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }
}
