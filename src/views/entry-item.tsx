import { Action, ActionPanel, Icon, List } from "@vicinae/api";
import type { ReactNode } from "react";

export interface EntryItemProps {
  path: string;
  name: string;
  subtitle?: string;
  isDirectory: boolean;
  /** Right-hand detail pane (shown when the list has `isShowingDetail`). */
  detail?: ReactNode;
  /** Title of the open action, e.g. «Abrir con Visor de imágenes». */
  openTitle?: string;
  /** Primary action for folders: navigate into it inside Vicinae. */
  onEnterFolder: () => void;
  /** Opens the entry with its default application (folders: the file manager). */
  onOpenFile: () => void;
}

/** Ctrl+O opens files and folders alike; Enter enters folders. */
const OPEN_SHORTCUT = { modifiers: ["ctrl" as const], key: "o" as const };

/** One row for a file or folder. The item id is the absolute path, so it stays stable across renders. */
export function EntryItem({
  path,
  name,
  subtitle,
  isDirectory,
  detail,
  openTitle = "Abrir",
  onEnterFolder,
  onOpenFile,
}: EntryItemProps) {
  const openAction = <Action title={openTitle} icon={Icon.ArrowNe} onAction={onOpenFile} shortcut={OPEN_SHORTCUT} />;
  return (
    <List.Item
      id={path}
      dragContent={{ file: path }}
      title={name}
      subtitle={subtitle}
      detail={detail}
      icon={isDirectory ? { value: Icon.Folder, tooltip: "Carpeta" } : { value: { fileIcon: path }, tooltip: "Archivo" }}
      actions={
        <ActionPanel>
          {isDirectory && <Action title="Entrar en la carpeta" icon={Icon.ArrowRight} onAction={onEnterFolder} />}
          {openAction}
          <Action.CopyToClipboard
            title="Copiar ruta"
            content={path}
            shortcut={{ modifiers: ["ctrl", "shift"], key: "c" }}
          />
        </ActionPanel>
      }
    />
  );
}
