import { Action, ActionPanel, Icon, List } from "@vicinae/api";

export interface EntryItemProps {
  path: string;
  name: string;
  subtitle?: string;
  isDirectory: boolean;
  /** Primary action for folders: navigate into it inside Vicinae. */
  onEnterFolder: () => void;
  onOpenFile: () => void;
}

/** One row for a file or folder. The item id is the absolute path, so it stays stable across renders. */
export function EntryItem({ path, name, subtitle, isDirectory, onEnterFolder, onOpenFile }: EntryItemProps) {
  return (
    <List.Item
      id={path}
      title={name}
      subtitle={subtitle}
      icon={isDirectory ? { value: Icon.Folder, tooltip: "Carpeta" } : { value: { fileIcon: path }, tooltip: "Archivo" }}
      actions={
        <ActionPanel>
          {isDirectory ? (
            <Action title="Entrar en la carpeta" icon={Icon.ArrowRight} onAction={onEnterFolder} />
          ) : (
            <Action title="Abrir" icon={Icon.ArrowNe} onAction={onOpenFile} />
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
