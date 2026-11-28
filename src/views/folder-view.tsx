import { Action, ActionPanel, Icon, List, useNavigation } from "@vicinae/api";
import { basename } from "node:path";
import { useCallback, useEffect, useRef, useState } from "react";
import { filterEntries, type DirResult } from "../lib/directory";
import { displayPath } from "../lib/search";
import type { Services } from "../services";
import { EntryItem } from "./entry-item";
import { openTitle, PreviewDetail, useSelectedPreview } from "./preview";

export interface FolderViewProps {
  path: string;
  services: Services;
}

/**
 * Children of one folder, read directly from the file system. Each folder is its own view on
 * Vicinae's navigation stack: entering a subfolder pushes a new FolderView, and Back (Escape)
 * pops it. Parent views stay mounted, so their filter, data and selection are untouched.
 */
export function FolderView({ path, services }: FolderViewProps) {
  const { push } = useNavigation();
  const [filter, setFilter] = useState("");
  const [result, setResult] = useState<DirResult | null>(null);
  const loadId = useRef(0);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    setResult(null);
    const next = await services.listDirectory(path);
    if (id === loadId.current) setResult(next);
  }, [path, services]);

  useEffect(() => {
    void load();
    return () => {
      loadId.current += 1; // discard a read that finishes after unmount
    };
  }, [load]);

  const shownPath = displayPath(path, services.home);
  const name = basename(path) || path;
  const reload = <Action title="Recargar" icon={Icon.ArrowClockwise} onAction={load} shortcut={{ modifiers: ["ctrl"], key: "r" }} />;
  const entries = result?.ok ? filterEntries(result.entries, filter) : [];
  const { onSelectionChange, selectedPath, preview } = useSelectedPreview(services, entries);

  let empty: React.ReactNode = null;
  if (result && !result.ok) {
    empty = (
      <List.EmptyView
        icon={Icon.Warning}
        title="No se pudo leer la carpeta"
        description={`${result.error.message}\n${shownPath}\nPulsa Esc para volver.`}
        actions={<ActionPanel>{reload}</ActionPanel>}
      />
    );
  } else if (result?.ok && result.entries.length === 0) {
    empty = (
      <List.EmptyView
        icon={Icon.Folder}
        title="Carpeta vacía"
        description={`${shownPath} no contiene elementos visibles.`}
        actions={<ActionPanel>{reload}</ActionPanel>}
      />
    );
  } else if (result?.ok && entries.length === 0) {
    empty = (
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="Ninguna coincidencia con el filtro"
        description={`Nada en ${shownPath} coincide con «${filter.trim()}». Borra el filtro para ver todo.`}
      />
    );
  }

  return (
    <List
      navigationTitle={shownPath}
      searchBarPlaceholder={`Filtrar en ${name}…`}
      filtering={false}
      searchText={filter}
      onSearchTextChange={setFilter}
      isLoading={result === null}
      isShowingDetail={entries.length > 0}
      onSelectionChange={onSelectionChange}
    >
      {empty}
      {entries.length > 0 && (
        <List.Section title={shownPath} subtitle={`${entries.length} de ${result?.ok ? result.entries.length : 0}`}>
          {entries.map((entry) => (
            <EntryItem
              key={entry.path}
              path={entry.path}
              name={entry.name}
              isDirectory={entry.isDirectory}
              detail={<PreviewDetail preview={entry.path === selectedPath ? preview : undefined} />}
              openTitle={openTitle(entry.path === selectedPath ? preview : undefined)}
              onEnterFolder={() => push(<FolderView path={entry.path} services={services} />)}
              onOpenFile={() => services.openFile(entry.path)}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
