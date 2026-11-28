import { mkdtemp, rm, writeFile, mkdir, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  formatModified,
  guessMimeType,
  isTextMime,
  loadPreview,
  parseMimeDatabase,
  previewMarkdown,
  type MimeDatabase,
} from "../src/lib/preview";

/** A tiny shared-mime-info database, same file formats as /usr/share/mime/{globs2,subclasses}. */
const db: MimeDatabase = parseMimeDatabase(
  [
    "# comment",
    "50:image/png:*.png",
    "50:text/markdown:*.md",
    "50:application/x-shellscript:*.sh",
    "50:application/pdf:*.pdf",
    "50:application/x-compressed-tar:*.tar.gz",
    "50:application/gzip:*.gz",
    "50:text/x-makefile:Makefile",
    "10:text/x-readme:readme*",
  ].join("\n"),
  ["application/x-shellscript text/plain", "text/markdown text/plain"].join("\n"),
);

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "file-dive-preview-"));
});
afterEach(async () => {
  await chmod(dir, 0o700).catch(() => {});
  await rm(dir, { recursive: true, force: true });
});

const opts = () => ({ home: dir, mimeDb: db, appName: async () => "Editor" });

describe("MIME database", () => {
  it("matches extensions case-insensitively, longest extension first, and literal names", () => {
    expect(guessMimeType("Foto.PNG", db)).toBe("image/png");
    expect(guessMimeType("copia.tar.gz", db)).toBe("application/x-compressed-tar");
    expect(guessMimeType("otro.gz", db)).toBe("application/gzip");
    expect(guessMimeType("Makefile", db)).toBe("text/x-makefile");
    expect(guessMimeType("sin-extension", db)).toBeUndefined();
  });

  it("treats text/* and subclasses of text/plain as text", () => {
    expect(isTextMime("text/x-makefile", db)).toBe(true);
    expect(isTextMime("application/x-shellscript", db)).toBe(true);
    expect(isTextMime("application/pdf", db)).toBe(false);
    expect(isTextMime("image/png", db)).toBe(false);
  });
});

describe("loadPreview", () => {
  it("previews an image through a file: URL and shows Name, Path, Type and Last modified", async () => {
    const path = join(dir, "Mi foto (1).png");
    await writeFile(path, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]));
    const p = await loadPreview(path, opts());
    expect(p.content).toEqual({ kind: "image" });
    expect(p.name).toBe("Mi foto (1).png");
    expect(p.displayPath).toBe("~/Mi foto (1).png");
    expect(p.mimeType).toBe("image/png");
    expect(p.modified).toBeInstanceOf(Date);
    expect(p.appName).toBe("Editor");
    expect(previewMarkdown(p)).toBe(`![Mi foto (1).png](file://${dir.replace(/ /g, "%20")}/Mi%20foto%20%281%29.png)`);
  });

  it("shows at most 10 KiB of a text file in a code block", async () => {
    const path = join(dir, "notas.md");
    await writeFile(path, "a".repeat(10 * 1024) + "TAIL");
    const p = await loadPreview(path, opts());
    expect(p.content).toEqual({ kind: "text", text: "a".repeat(10 * 1024) });
    expect(previewMarkdown(p)).toBe("```\n" + "a".repeat(10 * 1024) + "\n```");
  });

  it("uses a fence longer than any backtick run in the text", async () => {
    const path = join(dir, "script.sh");
    await writeFile(path, "echo ```hola````\n");
    const p = await loadPreview(path, opts());
    expect(previewMarkdown(p)).toBe("`````\necho ```hola````\n\n`````");
  });

  it("does not cut a multi-byte character at the 10 KiB limit", async () => {
    const path = join(dir, "acentos.md");
    await writeFile(path, "a".repeat(10 * 1024 - 1) + "ñ resto");
    const p = await loadPreview(path, opts());
    expect(p.content).toEqual({ kind: "text", text: "a".repeat(10 * 1024 - 1) });
  });

  it("previews unknown-type files only when their content is text", async () => {
    await writeFile(join(dir, "LEEME"), "hola\n");
    await writeFile(join(dir, "datos"), Buffer.from([0x68, 0x00, 0x69]));
    expect((await loadPreview(join(dir, "LEEME"), opts())).content).toEqual({ kind: "text", text: "hola\n" });
    expect((await loadPreview(join(dir, "LEEME"), opts())).mimeType).toBe("text/plain");
    const bin = await loadPreview(join(dir, "datos"), opts());
    expect(bin.content).toEqual({ kind: "none" });
    expect(bin.mimeType).toBe("application/octet-stream");
    expect(previewMarkdown(bin)).toBeUndefined();
  });

  it("shows no content for non-text types even if their bytes look like text", async () => {
    const path = join(dir, "resumen.pdf");
    await writeFile(path, "pdf");
    const p = await loadPreview(path, opts());
    expect(p.content).toEqual({ kind: "none" });
    expect(p.mimeType).toBe("application/pdf");
  });

  it("prefers the MIME type reported by Vicinae's index", async () => {
    const path = join(dir, "sin-extension");
    await writeFile(path, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const p = await loadPreview(path, { ...opts(), mimeHint: "image/png" });
    expect(p.mimeType).toBe("image/png");
    expect(p.content).toEqual({ kind: "image" });
  });

  it("says the preview is not available for empty, oversized or unreadable text files", async () => {
    await writeFile(join(dir, "vacio.md"), "");
    await writeFile(join(dir, "grande.md"), Buffer.alloc(2 * 1024 * 1024 + 1, 0x61));
    await writeFile(join(dir, "privado.md"), "secreto");
    await chmod(join(dir, "privado.md"), 0o000);
    for (const name of ["vacio.md", "grande.md", ...(process.getuid?.() === 0 ? [] : ["privado.md"])]) {
      const p = await loadPreview(join(dir, name), opts());
      expect(p.content, name).toEqual({ kind: "unavailable" });
      expect(previewMarkdown(p), name).toBe("_Vista previa no disponible_");
    }
  });

  it("describes folders with metadata only", async () => {
    const path = join(dir, "Carpeta");
    await mkdir(path);
    const p = await loadPreview(path, { ...opts(), appName: async () => "Archivos" });
    expect(p.content).toEqual({ kind: "folder" });
    expect(p.mimeType).toBe("inode/directory");
    expect(p.appName).toBe("Archivos");
    expect(previewMarkdown(p)).toBeUndefined();
  });

  it("reports a missing file without throwing and keeps the default app optional", async () => {
    const p = await loadPreview(join(dir, "no-existe.md"), {
      ...opts(),
      appName: async () => {
        throw new Error("sin app");
      },
    });
    expect(p.content).toEqual({ kind: "error", message: "El archivo ya no existe." });
    expect(p.appName).toBeUndefined();
    expect(p.modified).toBeUndefined();
    expect(previewMarkdown(p)).toBe("_No se pudo leer: El archivo ya no existe._");
  });

  it("formats the modification date in Spanish", () => {
    expect(formatModified(new Date(2026, 10, 28, 18, 3, 2))).toBe(
      new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(2026, 10, 28, 18, 3, 2)),
    );
  });
});
