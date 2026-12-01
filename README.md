# File Dive (Vicinae extension)

Adds one command, **File Dive**, to [Vicinae](https://vicinae.com) 0.30.1 on Linux:

1. Type a name to search files **and** folders using Vicinae's own file index.
2. Press **Enter** on a folder: its direct children replace the results, inside Vicinae.
3. Keep going at any depth; press **Esc** to go back with the previous query/filter and selection intact.
4. The right-hand pane previews the selected entry, like the built-in *Search Files*: images, the
   first 10 KiB of text files, and Name / Path / Type / Last modified for everything.

It is a separate command; the built-in *Search Files* is left untouched. No rename/move/delete,
type filter or content search.

## Install locally

Requirements: Vicinae 0.30.1 running, Node.js ≥ 18 and npm.

```bash
git clone https://github.com/manutepowa/vicinae-file-dive.git && cd vicinae-file-dive
npm install
npm test            # optional: unit + navigation tests
npm run build       # = vici build
```

`npm run build` type-checks, bundles and writes the extension to
`~/.local/share/vicinae/extensions/file-dive` (`$XDG_DATA_HOME/vicinae/extensions/…`),
Nothing global (config, hotkeys) is changed.

Vicinae scans its extensions directory when the server starts, so after the first install
(or if a rebuild does not show up) restart it:

```bash
systemctl --user restart vicinae.service   # if Vicinae runs as a user service
# or: vicinae server --replace
```

Check that it is loaded: `vicinae cmd ls | grep file-dive` should print
`@local/file-dive:search-and-navigate`. You can also open it directly with
`vicinae cmd launch @local/file-dive:search-and-navigate`.

Development mode with live reload: `npm run dev` (= `vici develop`, Vicinae must be running).

Uninstall: `rm -rf ~/.local/share/vicinae/extensions/file-dive`.

## Use

Open Vicinae, type `File Dive` and press **Enter**.

Drag a file or folder from either view to an app that accepts it, such as a browser upload area.
To copy the path as text instead, press **Ctrl+Shift+C**.

| Key | Where | Effect |
| --- | --- | --- |
| type | search view | Search files and folders by name (Vicinae index). |
| type | folder view | Filter **only** this folder's children; clearing it shows them all again. |
| ↑ / ↓ | any | Move the selection. |
| **Enter** | folder | Enter the folder inside Vicinae (primary action). |
| **Enter** | file | Open with the default application and close Vicinae. |
| **Ctrl+O** | file or folder | Open with the default application (folders: the file manager) and close Vicinae. The action shows the app, e.g. *Abrir con Archivos*. |
| **Esc** | folder view | Back to the previous view (works even with filter text). |
| **Backspace** | folder view, empty filter | Back as well (Vicinae default `pop_on_backspace: true`). |
| Shift+Esc | folder view | Back to Vicinae's root. |
| Ctrl+Shift+C | any item | Copy the full path. |
| Ctrl+R | folder view | Re-read the folder from disk. |

The back keys are Vicinae's native navigation stack; they were taken from the Vicinae v0.30.1
source (`navigation-controller.cpp`, `SearchBar.qml`, `extra/config.jsonc`), not guessed. Plain Tab cannot
be used as an action key: Vicinae 0.30.1 treats every unmodified key except Enter as text input
(`LauncherWindow::forwardKey`), so it never reaches extension shortcuts. At the
search view itself, Esc first clears the query and then closes Vicinae (standard launcher behaviour).

Folder view states are distinct: **Carpeta vacía**, **Ninguna coincidencia con el filtro** and
**No se pudo leer la carpeta** (missing folder, no permission, …). An error never closes the
command; Esc still goes back. Hidden entries (dot files) are not listed.

## How it works

- **Global search** — `FileSearch.search()` from `@vicinae/api`, the SDK binding to the same index
  as `vicinae fs query --json`. No second indexer, no subprocess. (The CLI was evaluated: it needs
  ≥ 3 characters and treats queries starting with `-` as flags, so the SDK call is used instead.)
  Responses are tagged; an older or abandoned search response is discarded.
- **Folder navigation** — every folder is its own `List` pushed with `useNavigation().push`. Its
  children come from `fs.promises.readdir(dir, { withFileTypes: true })`, so new or empty folders
  work even if they are not indexed. Folders first, then files, natural name order.
- **Preview** — the SDK offers no reusable native file preview (`FilePreview` is internal to the
  built-in command), so the pane is a `List.Item.Detail`: Markdown with a `file:` image URL or a
  fenced block with the first 10 KiB of text, plus metadata labels. Same rules as the built-in
  command: text only for text MIME types (or untyped files whose content is UTF-8 without NUL
  bytes) up to 2 MiB; folders, PDFs, videos and other types show metadata only. The MIME type comes
  from Vicinae's index when it reports one, otherwise from the system shared-mime-info database
  (`globs2` + `subclasses`, the one Qt uses). Only the selected row is loaded; the open action's
  title uses `getDefaultApplication()`.
- **Back** — Vicinae keeps the parent views mounted and restores their search text and selection
  on pop. Entering a folder freezes the search view (pending searches are cancelled), so the
  results you return to are exactly the ones you left.

Layout: `src/search-and-navigate.tsx` (command), `src/views/` (search, folder, row),
`src/lib/` (directory listing, search mapping, preview, stale-response guard), `test/`.

## Tests

`npm test` runs Vitest against a temporary tree (two `Facturas` folders, a `2026` subfolder, a
file, an empty folder) — never your documents. `test/navigation.test.tsx` drives the views through
a small stand-in of the Vicinae runtime's navigation stack and checks: search → enter → deeper →
back ×2, Enter on a folder never calls the file opener, only immediate children, local filter,
empty/unreadable folders, late search responses, the detail pane (search and folder views, only
the selected row loaded) and Enter vs Ctrl+O. `test/preview.test.ts` covers MIME lookup, image /
text / binary / oversized / empty / unreadable / missing entries and the 10 KiB limit. `npm run typecheck` and `npm run lint`
(manifest) are also available.
