import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import React from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@vicinae/api", () => import("./vicinae-mock"));

import { listDirectory } from "../src/lib/directory";
import { loadPreview, parseMimeDatabase } from "../src/lib/preview";
import type { IndexedFile } from "../src/lib/search";
import type { Services } from "../src/services";
import { SearchView } from "../src/views/search-view";
import { navigation, NavigationProvider } from "./vicinae-mock";
import { createFixture, type Fixture } from "./fixtures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Fake index: walks the temporary fixture and matches names case-insensitively. */
async function walk(dir: string): Promise<IndexedFile[]> {
  const out: IndexedFile[] = [];
  for (const d of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, d.name);
    out.push({ path, category: d.isDirectory() ? "Directory" : "Document" });
    if (d.isDirectory()) out.push(...(await walk(path)));
  }
  return out;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

let fx: Fixture;
let renderer: ReactTestRenderer;
let services: Services & {
  openFile: ReturnType<typeof vi.fn>;
  search: ReturnType<typeof vi.fn>;
  loadPreview: ReturnType<typeof vi.fn>;
};
/** Selected item per view index — the native side keeps it while the view stays mounted. */
let selected: Map<number, string>;

beforeEach(async () => {
  fx = await createFixture();
  selected = new Map();
  services = {
    home: fx.root,
    searchDelayMs: 0,
    listDirectory,
    openFile: vi.fn(async () => {}),
    loadPreview: vi.fn((path: string, mimeHint?: string) =>
      loadPreview(path, {
        home: fx.root,
        mimeHint,
        mimeDb: parseMimeDatabase("50:application/pdf:*.pdf\n50:text/markdown:*.md", "text/markdown text/plain"),
        appName: async (p) => (p.endsWith(".pdf") ? "Visor de PDF" : "Archivos"),
      }),
    ),
    search: vi.fn(async (q: string) =>
      (await walk(fx.root)).filter((f) => f.path.split("/").pop()!.toLowerCase().includes(q.toLowerCase())),
    ),
  };
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  await fx.cleanup();
});

const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));

async function mount() {
  await act(async () => {
    renderer = create(<NavigationProvider root={<SearchView services={services} />} />);
  });
  await flush();
}

function views(): ReactTestInstance[] {
  return renderer.root.findAll((n) => n.type === ("view" as never));
}
function topList(): ReactTestInstance {
  const vs = views();
  return vs[vs.length - 1].find((n) => n.type === ("list" as never));
}
function items(list = topList()) {
  return list.findAll((n) => n.type === ("item" as never)).map((n) => {
    const { id, title, subtitle, icon } = n.props as { id: string; title: string; subtitle?: string; icon: { tooltip: string } };
    return { id, title, subtitle, icon: { tooltip: icon.tooltip } };
  });
}
function emptyTitle(list = topList()): string | undefined {
  return list.findAll((n) => n.type === ("empty" as never))[0]?.props.title;
}
async function type(text: string) {
  await act(async () => topList().props.onSearchTextChange(text));
  await flush();
}
async function select(id: string) {
  expect(items().map((i) => i.id)).toContain(id);
  selected.set(views().length - 1, id);
  await act(async () => topList().props.onSelectionChange?.(id));
  await flush();
}
function selectedItem(): ReactTestInstance {
  const id = selected.get(views().length - 1)!;
  return topList().find((n) => n.type === ("item" as never) && n.props.id === id);
}
/** Right-hand pane of the selected item: markdown plus metadata labels. */
function detail() {
  const node = selectedItem().find((n) => n.type === ("detail" as never));
  const labels = Object.fromEntries(
    node.findAll((n) => n.type === ("label" as never)).map((l) => [l.props.title, l.props.text]),
  );
  return { markdown: node.props.markdown as string | undefined, isLoading: node.props.isLoading as boolean, labels };
}
function actions() {
  return selectedItem()
    .findAll((n) => n.type === ("action" as never))
    .map((a) => ({ title: a.props.title as string, shortcut: a.props.shortcut, run: a.props.onAction as () => void }));
}
/** Enter = the first (primary) action of the selected item. */
async function enter() {
  const primary = actions()[0];
  await act(async () => primary.run());
  await flush();
}
/** Tab = the action bound to the Tab key: enter the selected folder inside Vicinae. */
async function dive() {
  const action = actions().find((a) => (a.shortcut as { key?: string } | undefined)?.key === "tab");
  expect(action, "selected item has a Tab action").toBeDefined();
  await act(async () => action!.run());
  await flush();
}
async function back() {
  await act(async () => navigation.pop());
  await flush();
}

describe("File Dive", () => {
  it("search → enter folder → go deeper → back twice restores filter, query and selection", async () => {
    await mount();
    expect(emptyTitle()).toBe("Escribe para buscar archivos y carpetas");

    await type("facturas");
    const results = items();
    expect(results.map((r) => [r.title, r.subtitle, r.icon.tooltip])).toEqual([
      ["Facturas", "~/Archivo", "Carpeta"],
      ["Facturas", "~/Documentos", "Carpeta"],
    ]);

    await select(fx.facturas);
    await dive();

    expect(services.openFile).not.toHaveBeenCalled();
    expect(views()).toHaveLength(2);
    const folder = topList();
    expect(folder.props.searchText).toBe("");
    expect(folder.props.navigationTitle).toBe("~/Documentos/Facturas");
    expect(items().map((i) => [i.title, i.icon.tooltip])).toEqual([
      ["2025", "Carpeta"],
      ["2026", "Carpeta"],
      ["resumen.pdf", "Archivo"],
    ]);

    await select(fx.facturas2026);
    await dive();
    expect(services.openFile).not.toHaveBeenCalled();
    expect(topList().props.navigationTitle).toBe("~/Documentos/Facturas/2026");
    expect(items().map((i) => i.title)).toEqual(["Trimestre", "enero.pdf"]);

    await back();
    expect(views()).toHaveLength(2);
    expect(topList().props.navigationTitle).toBe("~/Documentos/Facturas");
    expect(topList().props.searchText).toBe("");
    expect(items().map((i) => i.title)).toEqual(["2025", "2026", "resumen.pdf"]);
    expect(items().map((i) => i.id)).toContain(selected.get(1));
    expect(selected.get(1)).toBe(fx.facturas2026);

    await back();
    expect(views()).toHaveLength(1);
    expect(topList().props.searchText).toBe("facturas");
    expect(items()).toEqual(results);
    expect(selected.get(0)).toBe(fx.facturas);
    expect(services.search).toHaveBeenCalledTimes(1); // Back did not re-run the search
  });

  it("Enter on a file opens it with the default app and does not navigate", async () => {
    await mount();
    await type("resumen");
    await select(join(fx.facturas, "resumen.pdf"));
    await enter();
    expect(services.openFile).toHaveBeenCalledWith(join(fx.facturas, "resumen.pdf"));
    expect(views()).toHaveLength(1);
  });

  it("filters only the current folder's children and never searches globally", async () => {
    await mount();
    await type("facturas");
    await select(fx.facturas);
    await dive();
    const calls = services.search.mock.calls.length;

    await type("2026");
    expect(items().map((i) => i.title)).toEqual(["2026"]);
    await type("pdf");
    expect(items().map((i) => i.title)).toEqual(["resumen.pdf"]);
    await type("enero"); // exists only as a grandchild
    expect(items()).toEqual([]);
    expect(emptyTitle()).toBe("Ninguna coincidencia con el filtro");
    await type("");
    expect(items().map((i) => i.title)).toEqual(["2025", "2026", "resumen.pdf"]);
    expect(services.search.mock.calls.length).toBe(calls);
  });

  it("distinguishes an empty folder from an unreadable one and keeps Back available", async () => {
    await mount();
    await type("vacia");
    await select(fx.empty);
    await dive();
    expect(items()).toEqual([]);
    expect(emptyTitle()).toBe("Carpeta vacía");
    await back();

    await type("facturas");
    await fx.cleanup(); // the whole tree disappears after the search
    await select(fx.otherFacturas);
    await dive();
    expect(views()).toHaveLength(2);
    expect(emptyTitle()).toBe("No se pudo leer la carpeta");
    expect(topList().findAll((n) => n.type === ("empty" as never))[0].props.description).toContain("La carpeta ya no existe.");
    await back();
    expect(views()).toHaveLength(1);
    expect(topList().props.searchText).toBe("facturas");
  });

  it("ignores search responses that arrive late, including after entering a folder", async () => {
    const slow = deferred<IndexedFile[]>();
    const real = services.search.getMockImplementation()!;
    await mount();

    // Out-of-order responses: the older query resolves last and must be ignored.
    services.search.mockImplementationOnce(() => slow.promise);
    await type("fac");
    await type("facturas");
    const current = items();
    await act(async () => slow.resolve([{ path: "/stale/fac.txt", category: "Document" }]));
    await flush();
    expect(items()).toEqual(current);

    // A search still running when the user enters a folder must not touch either view.
    const late = deferred<IndexedFile[]>();
    services.search.mockImplementationOnce(() => late.promise);
    await type("facturas 2");
    await select(fx.facturas);
    await dive();
    await act(async () => late.resolve([{ path: "/stale/late.txt", category: "Document" }]));
    await flush();
    expect(items().map((i) => i.title)).toEqual(["2025", "2026", "resumen.pdf"]);
    await back();
    expect(items()).toEqual(current);
    expect(real).toBeTypeOf("function");
  });
});

describe("Vista previa, Enter, Tab y Ctrl+O", () => {
  it("shows a text preview with Name, Path, Type and Last modified in the search view", async () => {
    await writeFile(join(fx.facturas, "notas.md"), "# Hola\n");
    await mount();
    await type("notas");
    expect(topList().props.isShowingDetail).toBe(true);
    await select(join(fx.facturas, "notas.md"));
    const d = detail();
    expect(d.markdown).toBe("```\n# Hola\n\n```");
    expect(d.labels).toMatchObject({
      Nombre: "notas.md",
      Ruta: "~/Documentos/Facturas/notas.md",
      Tipo: "text/markdown",
    });
    expect(d.labels["Última modificación"]).toMatch(/2\d{3}/);
    expect(services.loadPreview).toHaveBeenCalledWith(join(fx.facturas, "notas.md"), undefined);
  });

  it("loads the preview only for the selected item, the first one until the user moves", async () => {
    await mount();
    await type("facturas");
    expect(services.loadPreview).toHaveBeenCalledTimes(1);
    expect(services.loadPreview).toHaveBeenCalledWith(fx.otherFacturas, undefined);
    await select(fx.facturas);
    expect(services.loadPreview).toHaveBeenCalledTimes(2);
    expect(detail().labels).toMatchObject({ Nombre: "Facturas", Ruta: "~/Documentos/Facturas", Tipo: "inode/directory" });
    expect(detail().markdown).toBeUndefined();
  });

  it("passes the MIME type from Vicinae's index to the preview", async () => {
    services.search.mockImplementationOnce(async () => [
      { path: join(fx.facturas, "resumen.pdf"), category: "Document", mimeType: "application/x-from-index" },
    ]);
    await mount();
    await type("resumen");
    expect(services.loadPreview).toHaveBeenCalledWith(join(fx.facturas, "resumen.pdf"), "application/x-from-index");
    await select(join(fx.facturas, "resumen.pdf"));
    expect(detail().labels.Tipo).toBe("application/x-from-index");
  });

  it("shows the preview inside folders too", async () => {
    await mount();
    await type("facturas");
    await select(fx.facturas);
    await dive();
    expect(topList().props.isShowingDetail).toBe(true);
    await select(join(fx.facturas, "resumen.pdf"));
    expect(detail().labels).toMatchObject({ Nombre: "resumen.pdf", Tipo: "application/pdf" });
  });

  it("does not show the detail pane while a view has no items", async () => {
    await mount();
    expect(topList().props.isShowingDetail).toBe(false);
    await type("vacia");
    await select(fx.empty);
    await dive();
    expect(topList().props.isShowingDetail).toBe(false);
  });

  it("on a folder, Enter (and Ctrl+O) opens it with the default app and Tab enters it", async () => {
    await mount();
    await type("facturas");
    await select(fx.facturas);
    expect(actions().map((a) => [a.title, a.shortcut])).toEqual([
      ["Abrir con Archivos", { modifiers: ["ctrl"], key: "o" }],
      ["Entrar en la carpeta", { modifiers: [], key: "tab" }],
      ["Copiar ruta", { modifiers: ["ctrl", "shift"], key: "c" }],
    ]);
    await enter();
    expect(services.openFile).toHaveBeenCalledWith(fx.facturas);
    expect(views()).toHaveLength(1);

    await dive();
    expect(views()).toHaveLength(2);
    expect(topList().props.navigationTitle).toBe("~/Documentos/Facturas");
    expect(services.openFile).toHaveBeenCalledTimes(1);
  });

  it("on a file, Enter and Ctrl+O both open it, titled with the default app", async () => {
    await mount();
    await type("resumen");
    await select(join(fx.facturas, "resumen.pdf"));
    expect(actions().map((a) => [a.title, a.shortcut])).toEqual([
      ["Abrir con Visor de PDF", { modifiers: ["ctrl"], key: "o" }],
      ["Copiar ruta", { modifiers: ["ctrl", "shift"], key: "c" }],
    ]);
    expect(actions().some((a) => (a.shortcut as { key?: string } | undefined)?.key === "tab")).toBe(false);
    await enter();
    expect(services.openFile).toHaveBeenCalledWith(join(fx.facturas, "resumen.pdf"));
  });

  it("keeps a generic open title while the default app is unknown", async () => {
    services.loadPreview.mockImplementation(() => new Promise(() => {}));
    await mount();
    await type("resumen");
    await select(join(fx.facturas, "resumen.pdf"));
    expect(actions()[0].title).toBe("Abrir");
    expect(detail().isLoading).toBe(true);
  });

  it("Back after Tab keeps a nonempty folder filter, the query and the selected preview", async () => {
    await mount();
    await type("facturas");
    await select(fx.facturas);
    await dive();
    await type("2026");
    await select(fx.facturas2026);
    await dive();
    expect(topList().props.searchText).toBe("");
    await back();
    expect(topList().props.searchText).toBe("2026");
    expect(items().map((item) => item.id)).toEqual([fx.facturas2026]);
    expect(detail().labels).toMatchObject({ Nombre: "2026", Ruta: "~/Documentos/Facturas/2026" });
    await back();
    expect(topList().props.searchText).toBe("facturas");
    expect(detail().labels.Ruta).toBe("~/Documentos/Facturas");
    expect(services.openFile).not.toHaveBeenCalled();
  });
});
