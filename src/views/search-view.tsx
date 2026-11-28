import { Icon, List, useNavigation } from "@vicinae/api";
import { useEffect, useRef, useState } from "react";
import { createLatestGuard } from "../lib/latest";
import { SEARCH_LIMIT, toSearchHit, type SearchHit } from "../lib/search";
import type { Services } from "../services";
import { EntryItem } from "./entry-item";
import { FolderView } from "./folder-view";
import { openTitle, PreviewDetail, useSelectedPreview } from "./preview";

/** Global search over Vicinae's file index (files and folders, by name). */
export function SearchView({ services }: { services: Services }) {
  const { push } = useNavigation();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guard = useRef(createLatestGuard()).current;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { onSelectionChange, selectedPath, preview } = useSelectedPreview(services, hits);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      guard.invalidate();
    },
    [guard],
  );

  const onSearchTextChange = (text: string) => {
    // The search bar stays controlled and updates immediately; only the index query is debounced.
    setQuery(text);
    clearTimeout(timer.current);
    const q = text.trim();
    if (!q) {
      guard.invalidate();
      setHits([]);
      setLoading(false);
      setError(null);
      return;
    }
    const token = guard.next();
    setLoading(true);
    timer.current = setTimeout(() => runSearch(q, token), services.searchDelayMs);
  };

  const runSearch = (q: string, token: number) => {
    if (!guard.isCurrent(token)) return;
    services.search(q, SEARCH_LIMIT).then(
      (files) => {
        if (!guard.isCurrent(token)) return; // an older or abandoned search: ignore it
        setHits(files.map((f) => toSearchHit(f, services.home)));
        setError(null);
        setLoading(false);
      },
      (err: unknown) => {
        if (!guard.isCurrent(token)) return;
        setHits([]);
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      },
    );
  };

  const enterFolder = (path: string) => {
    // Freeze this view as the user saw it: a pending search must not replace the results
    // (and the selection) we come back to with Back.
    clearTimeout(timer.current);
    guard.invalidate();
    setLoading(false);
    push(<FolderView path={path} services={services} />);
  };

  let empty: React.ReactNode = null;
  if (!query.trim()) {
    empty = <List.EmptyView icon={Icon.MagnifyingGlass} title="Escribe para buscar archivos y carpetas" />;
  } else if (error) {
    empty = <List.EmptyView icon={Icon.Warning} title="No se pudo consultar el índice de Vicinae" description={error} />;
  } else if (!loading && hits.length === 0) {
    empty = <List.EmptyView icon={Icon.MagnifyingGlass} title={`Sin resultados para «${query.trim()}»`} />;
  }

  return (
    <List
      searchBarPlaceholder="Buscar archivos y carpetas…"
      filtering={false}
      searchText={query}
      onSearchTextChange={onSearchTextChange}
      isLoading={loading}
      isShowingDetail={hits.length > 0}
      onSelectionChange={onSelectionChange}
    >
      {empty}
      {hits.map((hit) => (
        <EntryItem
          key={hit.path}
          path={hit.path}
          name={hit.name}
          subtitle={hit.parent}
          isDirectory={hit.isDirectory}
          detail={<PreviewDetail preview={hit.path === selectedPath ? preview : undefined} />}
          openTitle={openTitle(hit.path === selectedPath ? preview : undefined)}
          onEnterFolder={() => enterFolder(hit.path)}
          onOpenFile={() => services.openFile(hit.path)}
        />
      ))}
    </List>
  );
}
