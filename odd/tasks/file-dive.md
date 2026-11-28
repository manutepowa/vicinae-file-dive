# File Dive (Vicinae 0.30.1 extension; formerly "File Navigator")

Command «File Dive» (titled «Buscar y navegar» until L8): global file/folder search via Vicinae's index, then in-launcher folder navigation using the SDK navigation stack.

## Specs

- S1 Use case: «Abro «Buscar y navegar» y escribo `facturas`.» → folder selectable → Enter → «La lista principal deja de mostrar los resultados de `facturas` y ahora muestra los hijos directos de `~/Documentos/Facturas`» → Enter on `2026/` repeats at any depth → «Pulso Atrás y vuelvo a `Facturas`, con `2026/` seleccionado. Pulso Atrás otra vez y recupero la búsqueda `facturas`, con la carpeta original seleccionada.»
- S2 «los hijos de la carpeta sustituyan a los resultados y sean seleccionables». Preview, opening the system file manager or recursive search are NOT equivalent.
- S3 Global search: «busca por nombre tanto archivos como carpetas. Muestra el nombre, un icono que distinga el tipo y suficiente información de la ruta para diferenciar dos resultados con el mismo nombre. Si la consulta está vacía al iniciar, basta con una indicación breve para empezar a escribir.»
- S4 Inside a folder: «limpia el texto visible de búsqueda y muestra inmediatamente todos sus hijos directos visibles, sin incluir nietos. Ordena primero las carpetas y después los archivos, por nombre dentro de cada grupo. Muestra la ruta actual en el título o subtítulo. Si escribo aquí, filtra solo los hijos de esa carpeta; borrar el filtro vuelve a mostrarlos todos. No conviertas el filtro en una nueva búsqueda global.»
- S5 Enter on folder = enter inside Vicinae, primary action. Enter on file = open with default app.
- S6 Back: «volver exactamente a la vista anterior, conservando su consulta o filtro y, si la entrada sigue existiendo, la selección». Native SDK navigation; README states the verified Linux key.
- S7 Global search reuses Vicinae's index (CLI args passed separately, never shell-interpolated); folder listing via `fs.promises.readdir` `withFileTypes`; late search responses must not overwrite the current directory; no second indexer.
- S8 Distinguish «carpeta vacía», «ninguna coincidencia con el filtro» and «no se pudo leer la carpeta»; errors never close the command nor block going back.
- S9 Out of scope: rename, move, copy, delete, content search, store publishing. (Thumbnails/preview: superseded by S11.)
- S10 Tests with temp dir: two `Facturas` folders, a `2026` subfolder, a file, an empty folder; cover Enter-on-folder not opening externally, immediate children only, Back restoring query+selection, local filter, late search response. README with install/open/keys. Separate verified vs manual.
- S11 Preview (L5): «la extensión oficial que tiene Vicinay de Search Files, Tiene preview de los archivos, las imágenes y todo. Y para mi extensión esta también quiero todo eso.» Scope chosen by the user: «Solo la vista previa», shown «en ambas vistas» (search and inside folders). Parity with built-in Search Files v0.30.1: right pane with image preview (image/*), text preview up to 10 KiB for text MIME types on readable files ≤ 2 MiB, nothing for folders/other types, «Vista previa no disponible» for empty/oversized/unreadable text; metadata Name, Path (~-abbreviated), Type (MIME), Last modified; primary open action titled «Abrir con <app>» with the default application. Type filter and extra actions are NOT in scope.
- S12 Ctrl+O (L6): «como "Enter" lo que hace es navegar hacia dentro, que control+o lo que haga es abrir.» Ctrl+O opens the selected entry with its default application (folders in the file manager), Enter keeps entering folders.

## Tasks

- [x] T1 S3,S7 scaffold + search adapter + tests — inline — commit: initial
- [x] T2 S4,S5,S8 directory listing/sorting/filter logic + tests — inline — commit: initial
- [x] T3 S1,S2,S5,S6 UI views (search + folder) wired to SDK navigation — inline — commit: initial
- [x] T4 S10 build, README, manual walkthrough — inline — commit: initial
- [x] T5 S11,S12 preview pane + metadata + «Abrir con <app>» + Ctrl+O, tests, README — inline — commit: 2843324

## Log

- L1 User request (Spanish), 2026-11-28: implement «File Navigator» extension, command «Buscar y navegar», for Vicinae 0.30.1 as specified above (full text in session).
- L2 Evidence: repo empty (only `.atl/`), not a git repo. `@vicinae/api@0.30.1` exists and exposes `FileSearch.search(query,{limit})` → `{path, category, mimeType?}` backed by the same index as `vicinae fs query --json` (verified CLI JSON: `[{path, score, category:"directory"|..., mimeType?}]`). SDK `List.Props` has no `selectedItemId`.
- L3 Explorer (Vicinae v0.30.1 source): pushed views keep parents mounted (navigation-provider.tsx); native restores parent search text and keeps selection on pop; no List selection setter; Esc pops (even with text), Backspace on empty search pops (pop_on_backspace default true), Shift+Esc to root; first action = Enter; Action.Open does not close the window; vici build writes to ~/.local/share/vicinae/extensions/<name>.
- L4 Decisions: SDK FileSearch.search over the CLI (CLI needs >=3 chars, '-' queries parsed as flags); own filtering (filtering=false) to distinguish empty states; controlled search text + 120 ms debounce instead of `throttle`; entering a folder cancels pending searches to freeze the parent. 18 tests green (mutation check: removing the stale guard fails the late-response test). Built and installed to ~/.local/share/vicinae/extensions/file-navigator; live GUI not exercised by the agent.
- L5 Install note: Vicinae (vicinae.service) only picked up the new extension after `systemctl --user restart vicinae.service`. User confirmed in the real Vicinae UI: the command works and Back restores the previous view (verbatim: «funciona el volver atrás»).
- L6 User, 2026-11-28 (verbatim): «Pues quiero llamar a esta extensión: File dive. vicinae-file-dive para github.» «Quiero que lo renombres todo, ya, la propia carpeta de este repositorio, la extensión dentro de Vicinal y todo.» → manifest name `file-dive`, title `File Dive`, repo folder `vicinae-file-dive`, old install `file-navigator` removed.
- L5 User request (Spanish), 2026-11-28: «Vale, pues esta extensión que hemos hecho para que pueda profundizar en las carpetas me gusta, pero la extensión oficial que tiene Vicinay de Search Files, Tiene preview de los archivos, las imágenes y todo. Y para mi extensión esta también quiero todo eso. Entonces, quiero que revises la oficial, la busques y lo programemos en esta.» Then: «Lo mismo puedes simplemente reutilizar funciones a través de su API.» Explorer: SDK 0.30.1 exposes no reusable native preview (FilePreview.qml is internal; Action.ToggleQuickLook is a stub; FileSearch returns only {path, category, mimeType?}; launchCommand cannot embed files/search). Reusable: List isShowingDetail + List.Item.Detail (markdown renders local images from file: URLs), Metadata.Label, getDefaultApplication. Decisions: MIME from the system shared-mime-info DB (/usr/share/mime globs2 + subclasses, same source Qt uses); load the preview only for the selected item.
- L6 User (Spanish), 2026-11-28: «Y que como "Enter" lo que hace es navegar hacia dentro, que control+o lo que haga es abrir.»
- L7 Evidence: 39 tests, typecheck, lint, vici build green; system MIME probe on real files (png, json, md, tsx, folder, dotfile) correct. GUI rendering of file: images and Ctrl+O binding pending manual check.
- L8 User (Spanish), 2026-11-28: «está perfecto, pero sigo viendo "Buscar y navegar", solo quiero ver File Dive». Command title changed to «File Dive» (subtitle removed); command id unchanged.
