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
  /** Folders only, bound to Tab: navigate into it inside Vicinae. */
  onEnterFolder: () => void;
  /** Primary action (Enter, also Ctrl+O): open with the default application (folders: the file manager). */
  onOpenFile: () => void;
}

/** Enter (primary action) and Ctrl+O open files and folders alike; Tab enters folders. */
const OPEN_SHORTCUT = { modifiers: ["ctrl" as const], key: "o" as const };
const ENTER_FOLDER_SHORTCUT = { modifiers: [], key: "tab" as const };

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
      title={name}
      subtitle={subtitle}
      detail={detail}
      icon={isDirectory ? { value: Icon.Folder, tooltip: "Carpeta" } : { value: { fileIcon: path }, tooltip: "Archivo" }}
      actions={
        <ActionPanel>
          {openAction}
          {isDirectory && (
            <Action
              title="Entrar en la carpeta"
              icon={Icon.ArrowRight}
              onAction={onEnterFolder}
              shortcut={ENTER_FOLDER_SHORTCUT}
            />
          )}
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
