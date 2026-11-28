import { readdir } from "node:fs/promises";
import { join } from "node:path";
import React from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@vicinae/api", () => import("./vicinae-mock"));

import { listDirectory } from "../src/lib/directory";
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
let services: Services & { openFile: ReturnType<typeof vi.fn>; search: ReturnType<typeof vi.fn> };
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
function select(id: string) {
  expect(items().map((i) => i.id)).toContain(id);
  selected.set(views().length - 1, id);
}
/** Enter = the first (primary) action of the selected item. */
async function enter() {
  const id = selected.get(views().length - 1)!;
  const item = topList().find((n) => n.type === ("item" as never) && n.props.id === id);
  const primary = item.findAll((n) => n.type === ("action" as never))[0];
  await act(async () => primary.props.onAction());
  await flush();
}
async function back() {
  await act(async () => navigation.pop());
  await flush();
}

describe("Buscar y navegar", () => {
  it("search → enter folder → go deeper → back twice restores filter, query and selection", async () => {
    await mount();
    expect(emptyTitle()).toBe("Escribe para buscar archivos y carpetas");

    await type("facturas");
    const results = items();
    expect(results.map((r) => [r.title, r.subtitle, r.icon.tooltip])).toEqual([
      ["Facturas", "~/Archivo", "Carpeta"],
      ["Facturas", "~/Documentos", "Carpeta"],
    ]);

    select(fx.facturas);
    await enter();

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

    select(fx.facturas2026);
    await enter();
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
    select(join(fx.facturas, "resumen.pdf"));
    await enter();
    expect(services.openFile).toHaveBeenCalledWith(join(fx.facturas, "resumen.pdf"));
    expect(views()).toHaveLength(1);
  });

  it("filters only the current folder's children and never searches globally", async () => {
    await mount();
    await type("facturas");
    select(fx.facturas);
    await enter();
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
    select(fx.empty);
    await enter();
    expect(items()).toEqual([]);
    expect(emptyTitle()).toBe("Carpeta vacía");
    await back();

    await type("facturas");
    await fx.cleanup(); // the whole tree disappears after the search
    select(fx.otherFacturas);
    await enter();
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
    select(fx.facturas);
    await enter();
    await act(async () => late.resolve([{ path: "/stale/late.txt", category: "Document" }]));
    await flush();
    expect(items().map((i) => i.title)).toEqual(["2025", "2026", "resumen.pdf"]);
    await back();
    expect(items()).toEqual(current);
    expect(real).toBeTypeOf("function");
  });
});
