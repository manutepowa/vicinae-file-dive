import { readFileSync } from "node:fs";
import { open, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { displayPath } from "./search";

/** Same limits as Vicinae's built-in Search Files preview (v0.30.1 `view-utils`). */
export const TEXT_PREVIEW_BYTES = 10 * 1024;
export const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;

export type PreviewContent =
  | { kind: "image" }
  | { kind: "text"; text: string }
  | { kind: "folder" }
  /** A type without a content preview (PDF, video, archive…): metadata only. */
  | { kind: "none" }
  /** A text file that is empty, too big or unreadable. */
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

export interface FilePreview {
  path: string;
  name: string;
  /** Full path with the home directory abbreviated as `~`. */
  displayPath: string;
  mimeType: string;
  modified?: Date;
  /** Name of the default application that opens this entry, when known. */
  appName?: string;
  content: PreviewContent;
}

/**
 * The subset of the freedesktop shared-mime-info database we need: the glob table (`globs2`) and
 * the type hierarchy (`subclasses`). It is the same database Qt uses for the built-in preview.
 */
export interface MimeDatabase {
  /** Lower-cased extension (without the dot) → MIME type, highest weight wins. */
  extensions: Map<string, string>;
  /** Exact file name → MIME type (`Makefile`). */
  names: Map<string, string>;
  /** MIME type → parent types. */
  parents: Map<string, string[]>;
}

export function parseMimeDatabase(globs2: string, subclasses: string): MimeDatabase {
  const db: MimeDatabase = { extensions: new Map(), names: new Map(), parents: new Map() };
  const weights = new Map<string, number>();
  for (const line of globs2.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const [weightText, mime, glob] = line.split(":");
    if (!mime || !glob) continue;
    const weight = Number(weightText);
    let key: string;
    let table: Map<string, string>;
    if (/^\*\.[^*?[\]]+$/.test(glob)) {
      key = `ext:${glob.slice(2).toLowerCase()}`;
      table = db.extensions;
    } else if (!/[*?[\]]/.test(glob)) {
      key = `name:${glob}`;
      table = db.names;
    } else {
      continue; // complex globs (`readme*`, `[Mm]akefile`) are rare; content sniffing covers them
    }
    if ((weights.get(key) ?? -1) >= weight) continue; // globs2 is sorted by weight; keep the first
    weights.set(key, weight);
    table.set(key.slice(key.indexOf(":") + 1), mime);
  }
  for (const line of subclasses.split("\n")) {
    const [child, parent] = line.trim().split(/\s+/);
    if (!child || !parent) continue;
    db.parents.set(child, [...(db.parents.get(child) ?? []), parent]);
  }
  return db;
}

export function guessMimeType(name: string, db: MimeDatabase): string | undefined {
  const exact = db.names.get(name);
  if (exact) return exact;
  const lower = name.toLowerCase();
  // Longest extension first: `copia.tar.gz` is a compressed tar, not just gzip.
  for (let dot = lower.indexOf("."); dot !== -1; dot = lower.indexOf(".", dot + 1)) {
    const mime = db.extensions.get(lower.slice(dot + 1));
    if (mime) return mime;
  }
  return undefined;
}

/** `text/*` or anything that inherits from `text/plain` (shell scripts, JSON, source code…). */
export function isTextMime(mime: string, db: MimeDatabase): boolean {
  const seen = new Set<string>();
  const queue = [mime];
  while (queue.length) {
    const current = queue.shift()!;
    if (current.startsWith("text/")) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    queue.push(...(db.parents.get(current) ?? []));
  }
  return false;
}

let systemDb: MimeDatabase | undefined;

/** The system database (`$XDG_DATA_HOME` first, then `$XDG_DATA_DIRS`), loaded once. */
export function systemMimeDatabase(): MimeDatabase {
  if (systemDb) return systemDb;
  const dataDirs = [
    process.env.XDG_DATA_HOME || join(homedir(), ".local/share"),
    ...(process.env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(":"),
  ];
  const read = (dir: string, file: string) => {
    try {
      return readFileSync(join(dir, "mime", file), "utf8");
    } catch {
      return "";
    }
  };
  // Earlier directories take precedence, so they go first in the concatenated tables.
  systemDb = parseMimeDatabase(
    dataDirs.map((d) => read(d, "globs2")).join("\n"),
    dataDirs.map((d) => read(d, "subclasses")).join("\n"),
  );
  return systemDb;
}

/** Image formats the launcher can draw. Others (PSD, XCF, RAW…) get metadata only. */
const RENDERABLE_IMAGES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/bmp",
  "image/svg+xml",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/tiff",
]);

/** Decodes UTF-8; returns undefined for binary data. A character cut by the read limit is dropped. */
function decodeText(bytes: Buffer, truncated: boolean): string | undefined {
  if (bytes.includes(0)) return undefined;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for (let drop = 0; drop <= (truncated ? 3 : 0); drop++) {
    try {
      return decoder.decode(bytes.subarray(0, bytes.length - drop));
    } catch {
      // try again without a partial trailing sequence
    }
  }
  return undefined;
}

async function readHead(path: string, size: number): Promise<Buffer> {
  const handle = await open(path, "r");
  try {
    const buffer = Buffer.alloc(Math.min(size, TEXT_PREVIEW_BYTES));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function describeReadError(err: unknown): string {
  const code = (err as NodeJS.ErrnoException)?.code;
  if (code === "ENOENT") return "El archivo ya no existe.";
  if (code === "EACCES" || code === "EPERM") return "No tienes permiso para leerlo.";
  return (err as Error)?.message ?? String(err);
}

export interface PreviewOptions {
  home: string;
  /** MIME type reported by Vicinae's index, preferred over the extension lookup. */
  mimeHint?: string;
  mimeDb?: MimeDatabase;
  /** Default application name for a path (`getDefaultApplication` in production). */
  appName?: (path: string) => Promise<string | undefined>;
}

/** Everything the detail pane shows for one entry. Never throws. */
export async function loadPreview(path: string, options: PreviewOptions): Promise<FilePreview> {
  const db = options.mimeDb ?? systemMimeDatabase();
  const name = basename(path) || path;
  const appName = options.appName?.(path).catch(() => undefined);
  const base = { path, name, displayPath: displayPath(path, options.home) };

  let info;
  try {
    info = await stat(path);
  } catch (err) {
    return {
      ...base,
      mimeType: options.mimeHint ?? guessMimeType(name, db) ?? "application/octet-stream",
      appName: await appName,
      content: { kind: "error", message: describeReadError(err) },
    };
  }

  const result = (mimeType: string, content: PreviewContent): Promise<FilePreview> =>
    Promise.resolve(appName).then((app) => ({ ...base, mimeType, modified: info.mtime, appName: app, content }));

  if (info.isDirectory()) return result("inode/directory", { kind: "folder" });

  const known = options.mimeHint ?? guessMimeType(name, db);
  if (known && RENDERABLE_IMAGES.has(known)) return result(known, { kind: "image" });
  if (known && !isTextMime(known, db)) return result(known, { kind: "none" });

  // Text by type, or unknown type: read the head and decide from the content.
  if (info.size === 0 || info.size > MAX_TEXT_FILE_BYTES) {
    return result(known ?? "application/octet-stream", known ? { kind: "unavailable" } : { kind: "none" });
  }
  let head: Buffer;
  try {
    head = await readHead(path, info.size);
  } catch {
    return result(known ?? "application/octet-stream", { kind: "unavailable" });
  }
  const text = decodeText(head, info.size > head.length);
  if (text === undefined) {
    return result(known ?? "application/octet-stream", known ? { kind: "unavailable" } : { kind: "none" });
  }
  return result(known ?? "text/plain", { kind: "text", text });
}

/** Markdown for the detail pane; undefined when there is nothing to show above the metadata. */
export function previewMarkdown(preview: FilePreview): string | undefined {
  const { content } = preview;
  switch (content.kind) {
    case "image": {
      // Vicinae draws Markdown images from local `file:` URLs. Parentheses would end the link.
      const url = pathToFileURL(preview.path).href.replace(/\(/g, "%28").replace(/\)/g, "%29");
      return `![${preview.name.replace(/[[\]]/g, "\\$&")}](${url})`;
    }
    case "text": {
      const longestRun = Math.max(0, ...(content.text.match(/`+/g) ?? []).map((run) => run.length));
      const fence = "`".repeat(Math.max(3, longestRun + 1));
      return `${fence}\n${content.text}\n${fence}`;
    }
    case "unavailable":
      return "_Vista previa no disponible_";
    case "error":
      return `_No se pudo leer: ${content.message}_`;
    default:
      return undefined;
  }
}

const dateFormat = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "medium" });

export function formatModified(date: Date): string {
  return dateFormat.format(date);
}
