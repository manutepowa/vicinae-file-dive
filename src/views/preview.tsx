import { List } from "@vicinae/api";
import { useEffect, useState } from "react";
import { formatModified, previewMarkdown, type FilePreview } from "../lib/preview";
import type { Services } from "../services";

/**
 * Tracks the selected row and loads the detail pane for it only (not for every result). Until the
 * user moves the selection, Vicinae selects the first row, so that one is previewed.
 */
export function useSelectedPreview(services: Services, entries: { path: string; mimeType?: string }[]) {
  const [selectedId, setSelectedId] = useState<string>();
  const [preview, setPreview] = useState<FilePreview>();
  const target = entries.find((e) => e.path === selectedId) ?? entries[0];
  const path = target?.path;
  const mimeHint = target?.mimeType;

  useEffect(() => {
    if (!path) return;
    let current = true; // a slow preview must not replace the one for a newer selection
    services.loadPreview(path, mimeHint).then((next) => {
      if (current) setPreview(next);
    });
    return () => {
      current = false;
    };
  }, [path, mimeHint, services]);

  return {
    onSelectionChange: (id: string | null) => setSelectedId(id ?? undefined),
    selectedPath: path,
    preview: preview?.path === path ? preview : undefined,
  };
}

/** Right-hand pane, laid out like Vicinae's built-in Search Files: preview, then metadata. */
export function PreviewDetail({ preview }: { preview?: FilePreview }) {
  if (!preview) return <List.Item.Detail isLoading />;
  return (
    <List.Item.Detail
      markdown={previewMarkdown(preview)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Nombre" text={preview.name} />
          <List.Item.Detail.Metadata.Label title="Ruta" text={preview.displayPath} />
          <List.Item.Detail.Metadata.Label title="Tipo" text={preview.mimeType} />
          {preview.modified && (
            <List.Item.Detail.Metadata.Label title="Última modificación" text={formatModified(preview.modified)} />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

export function openTitle(preview?: FilePreview): string {
  return preview?.appName ? `Abrir con ${preview.appName}` : "Abrir";
}
