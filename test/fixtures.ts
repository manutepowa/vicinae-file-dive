import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Temporary test tree (never the user's documents):
 *
 *   <root>/Documentos/Facturas/2025/
 *   <root>/Documentos/Facturas/2026/enero.pdf
 *   <root>/Documentos/Facturas/2026/Trimestre/      (grandchild of Facturas)
 *   <root>/Documentos/Facturas/resumen.pdf
 *   <root>/Documentos/Facturas/.oculto              (hidden, not listed)
 *   <root>/Archivo/Facturas/                       (second "Facturas", other path)
 *   <root>/Vacia/                                  (empty folder)
 */
export interface Fixture {
  root: string;
  facturas: string;
  facturas2026: string;
  otherFacturas: string;
  empty: string;
  cleanup: () => Promise<void>;
}

export async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "file-navigator-test-"));
  const facturas = join(root, "Documentos", "Facturas");
  const facturas2026 = join(facturas, "2026");
  const otherFacturas = join(root, "Archivo", "Facturas");
  const empty = join(root, "Vacia");

  await mkdir(join(facturas, "2025"), { recursive: true });
  await mkdir(join(facturas2026, "Trimestre"), { recursive: true });
  await writeFile(join(facturas2026, "enero.pdf"), "pdf");
  await writeFile(join(facturas, "resumen.pdf"), "pdf");
  await writeFile(join(facturas, ".oculto"), "hidden");
  await mkdir(otherFacturas, { recursive: true });
  await mkdir(empty, { recursive: true });

  return {
    root,
    facturas,
    facturas2026,
    otherFacturas,
    empty,
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}
