import { chmod, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { filterEntries, listDirectory, sortEntries, type DirEntry } from "../src/lib/directory";
import { displayPath, toSearchHit } from "../src/lib/search";
import { createLatestGuard } from "../src/lib/latest";
import { createFixture, type Fixture } from "./fixtures";

let fx: Fixture;
beforeEach(async () => {
  fx = await createFixture();
});
afterEach(async () => {
  await fx.cleanup();
});

describe("listDirectory", () => {
  it("returns only immediate visible children, folders first then files, by name", async () => {
    const result = await listDirectory(fx.facturas);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entries.map((e) => [e.name, e.isDirectory])).toEqual([
      ["2025", true],
      ["2026", true],
      ["resumen.pdf", false],
    ]);
    // No grandchildren (2026/enero.pdf, 2026/Trimestre) and no hidden entries.
    expect(result.entries.every((e) => !e.name.startsWith("."))).toBe(true);
    expect(result.entries.map((e) => e.path)).toEqual([
      join(fx.facturas, "2025"),
      join(fx.facturas, "2026"),
      join(fx.facturas, "resumen.pdf"),
    ]);
  });

  it("lists a subfolder at the next depth", async () => {
    const result = await listDirectory(fx.facturas2026);
    expect(result.ok && result.entries.map((e) => e.name)).toEqual(["Trimestre", "enero.pdf"]);
  });

  it("returns an empty list for an empty folder", async () => {
    const result = await listDirectory(fx.empty);
    expect(result).toEqual({ ok: true, entries: [] });
  });

  it("reports a missing folder as an error instead of throwing", async () => {
    await rm(fx.empty, { recursive: true });
    const result = await listDirectory(fx.empty);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("ENOENT");
    expect(result.error.message).toBe("La carpeta ya no existe.");
  });

  it.skipIf(process.getuid?.() === 0)("reports a permission error", async () => {
    await chmod(fx.empty, 0o000);
    try {
      const result = await listDirectory(fx.empty);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("EACCES");
      expect(result.error.message).toBe("No tienes permiso para leer esta carpeta.");
    } finally {
      await chmod(fx.empty, 0o755);
    }
  });

  it("reads a folder created after start (no index involved)", async () => {
    const { mkdir } = await import("node:fs/promises");
    const fresh = join(fx.root, "Nueva");
    await mkdir(fresh);
    expect(await listDirectory(fresh)).toEqual({ ok: true, entries: [] });
  });
});

describe("sortEntries", () => {
  it("groups folders before files and sorts naturally within each group", () => {
    const e = (name: string, isDirectory: boolean): DirEntry => ({ name, isDirectory, path: `/x/${name}` });
    const sorted = sortEntries([e("b.txt", false), e("10", true), e("A.txt", false), e("2", true), e("beta", true)]);
    expect(sorted.map((x) => x.name)).toEqual(["2", "10", "beta", "A.txt", "b.txt"]);
  });
});

describe("filterEntries", () => {
  const entries: DirEntry[] = [
    { name: "2025", path: "/f/2025", isDirectory: true },
    { name: "2026", path: "/f/2026", isDirectory: true },
    { name: "resumen.pdf", path: "/f/resumen.pdf", isDirectory: false },
  ];
  it("keeps all entries for an empty or blank filter", () => {
    expect(filterEntries(entries, "")).toEqual(entries);
    expect(filterEntries(entries, "   ")).toEqual(entries);
  });
  it("matches names case- and accent-insensitively", () => {
    expect(filterEntries(entries, "2026").map((e) => e.name)).toEqual(["2026"]);
    expect(filterEntries(entries, "RESÚ").map((e) => e.name)).toEqual(["resumen.pdf"]);
  });
  it("returns nothing when no child matches", () => {
    expect(filterEntries(entries, "zzz")).toEqual([]);
  });
});

describe("search adapter", () => {
  it("maps Vicinae index results to hits with kind and parent path", () => {
    expect(toSearchHit({ path: "/home/u/Documentos/Facturas", category: "Directory" }, "/home/u")).toEqual({
      path: "/home/u/Documentos/Facturas",
      name: "Facturas",
      parent: "~/Documentos",
      isDirectory: true,
    });
    expect(toSearchHit({ path: "/srv/x/resumen.pdf", category: "Document", mimeType: "application/pdf" }, "/home/u")).toEqual({
      path: "/srv/x/resumen.pdf",
      name: "resumen.pdf",
      parent: "/srv/x",
      isDirectory: false,
      mimeType: "application/pdf",
    });
  });

  it("abbreviates the home directory only on path boundaries", () => {
    expect(displayPath("/home/u", "/home/u")).toBe("~");
    expect(displayPath("/home/u/a", "/home/u")).toBe("~/a");
    expect(displayPath("/home/user2/a", "/home/u")).toBe("/home/user2/a");
  });
});

describe("createLatestGuard", () => {
  it("only accepts the newest request and none after invalidation", () => {
    const guard = createLatestGuard();
    const first = guard.next();
    const second = guard.next();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);
    guard.invalidate();
    expect(guard.isCurrent(second)).toBe(false);
  });
});
