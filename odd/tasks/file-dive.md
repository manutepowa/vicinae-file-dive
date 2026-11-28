# File Dive (Vicinae 0.30.1 extension; formerly "File Navigator")

Command «Buscar y navegar»: global file/folder search via Vicinae's index, then in-launcher folder navigation using the SDK navigation stack.

## Specs

- S1 Use case: «Abro «Buscar y navegar» y escribo `facturas`.» → folder selectable → Enter → «La lista principal deja de mostrar los resultados de `facturas` y ahora muestra los hijos directos de `~/Documentos/Facturas`» → Enter on `2026/` repeats at any depth → «Pulso Atrás y vuelvo a `Facturas`, con `2026/` seleccionado. Pulso Atrás otra vez y recupero la búsqueda `facturas`, con la carpeta original seleccionada.»
- S2 «los hijos de la carpeta sustituyan a los resultados y sean seleccionables». Preview, opening the system file manager or recursive search are NOT equivalent.
- S3 Global search: «busca por nombre tanto archivos como carpetas. Muestra el nombre, un icono que distinga el tipo y suficiente información de la ruta para diferenciar dos resultados con el mismo nombre. Si la consulta está vacía al iniciar, basta con una indicación breve para empezar a escribir.»
- S4 Inside a folder: «limpia el texto visible de búsqueda y muestra inmediatamente todos sus hijos directos visibles, sin incluir nietos. Ordena primero las carpetas y después los archivos, por nombre dentro de cada grupo. Muestra la ruta actual en el título o subtítulo. Si escribo aquí, filtra solo los hijos de esa carpeta; borrar el filtro vuelve a mostrarlos todos. No conviertas el filtro en una nueva búsqueda global.»
- S5 Enter on folder = enter inside Vicinae, primary action. Enter on file = open with default app.
- S6 Back: «volver exactamente a la vista anterior, conservando su consulta o filtro y, si la entrada sigue existiendo, la selección». Native SDK navigation; README states the verified Linux key.
- S7 Global search reuses Vicinae's index (CLI args passed separately, never shell-interpolated); folder listing via `fs.promises.readdir` `withFileTypes`; late search responses must not overwrite the current directory; no second indexer.
- S8 Distinguish «carpeta vacía», «ninguna coincidencia con el filtro» and «no se pudo leer la carpeta»; errors never close the command nor block going back.
- S9 Out of scope: rename, move, copy, delete, thumbnails, content search, store publishing.
- S10 Tests with temp dir: two `Facturas` folders, a `2026` subfolder, a file, an empty folder; cover Enter-on-folder not opening externally, immediate children only, Back restoring query+selection, local filter, late search response. README with install/open/keys. Separate verified vs manual.

## Tasks

- [x] T1 S3,S7 scaffold + search adapter + tests — inline — commit: initial
- [x] T2 S4,S5,S8 directory listing/sorting/filter logic + tests — inline — commit: initial
- [x] T3 S1,S2,S5,S6 UI views (search + folder) wired to SDK navigation — inline — commit: initial
- [x] T4 S10 build, README, manual walkthrough — inline — commit: initial

## Log

- L1 User request (Spanish), 2026-11-28: implement «File Navigator» extension, command «Buscar y navegar», for Vicinae 0.30.1 as specified above (full text in session).
- L2 Evidence: repo empty (only `.atl/`), not a git repo. `@vicinae/api@0.30.1` exists and exposes `FileSearch.search(query,{limit})` → `{path, category, mimeType?}` backed by the same index as `vicinae fs query --json` (verified CLI JSON: `[{path, score, category:"directory"|..., mimeType?}]`). SDK `List.Props` has no `selectedItemId`.
- L3 Explorer (Vicinae v0.30.1 source): pushed views keep parents mounted (navigation-provider.tsx); native restores parent search text and keeps selection on pop; no List selection setter; Esc pops (even with text), Backspace on empty search pops (pop_on_backspace default true), Shift+Esc to root; first action = Enter; Action.Open does not close the window; vici build writes to ~/.local/share/vicinae/extensions/<name>.
- L4 Decisions: SDK FileSearch.search over the CLI (CLI needs >=3 chars, '-' queries parsed as flags); own filtering (filtering=false) to distinguish empty states; controlled search text + 120 ms debounce instead of `throttle`; entering a folder cancels pending searches to freeze the parent. 18 tests green (mutation check: removing the stale guard fails the late-response test). Built and installed to ~/.local/share/vicinae/extensions/file-navigator; live GUI not exercised by the agent.
- L5 Install note: Vicinae (vicinae.service) only picked up the new extension after `systemctl --user restart vicinae.service`. User confirmed in the real Vicinae UI: the command works and Back restores the previous view (verbatim: «funciona el volver atrás»).
- L6 User, 2026-11-28 (verbatim): «Pues quiero llamar a esta extensión: File dive. vicinae-file-dive para github.» «Quiero que lo renombres todo, ya, la propia carpeta de este repositorio, la extensión dentro de Vicinal y todo.» → manifest name `file-dive`, title `File Dive`, repo folder `vicinae-file-dive`, old install `file-navigator` removed.
