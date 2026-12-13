# Test plan: heap-sort

Unit tests: `npm test` (node --test, `src/*.test.ts`). End-to-end: a second Obsidian instance
(`--user-data-dir=<scratch> --remote-debugging-port=9333`) on a copy of the real vault, where the notes
are copied as they are and every attachment is a sparse file with the same name and size. Driven over CDP.

| Test | Requirement | Scenario | Type | Result |
|---|---|---|---|---|
| T-1 | FR-1 | Two notes in one folder link a file → that folder's group | unit | pass |
| T-2 | FR-1 | Owners in two folders → shared; no owner → unused, with size | unit | pass |
| T-3 | FR-2 | Beside mode, root note, typed folder override | unit | pass |
| T-4 | FR-3 | File already in its folder is "in place" | unit | pass |
| T-5 | FR-4 | Target exists; two files to one path (first wins) | unit | pass |
| T-6 | FR-5 | Canvas-linked file is kept | unit | pass |
| T-7 | FR-6 | Pin puts a file in another group | unit | pass |
| T-8 | FR-7 | Scope: heap and `_assets` folders, never notes | unit | pass |
| T-9 | NFR-1 | 1,000 files / 600 notes plan in < 100 ms (measured ~4 ms) | unit | pass |
| T-10 | FR-11 | Big files excluded by exact path; fixed patterns always | unit | pass |
| T-11 | FR-11 | Glob characters in names escaped; Thai names untouched | unit | pass |
| T-12 | FR-12 | Log parsing; latest deletion of still-missing files | unit | pass |
| T-13 | FR-11 | One stable repo name per vault path | unit | pass |
| T-14 | FR-12 | Deleted-file log uses rename detection, so moved files aren't listed | unit | pass |
| T-15 | FR-13 | A version is read from its path in that commit (`<hash>:<old path>`), a deletion from `<hash>^` | unit | pass |
| T-16 | FR-8 | The undo list is saved every 25 moves or 2 s during a run (644 moves → 25 saves), plus once at the end | unit | pass |
| T-17 | FR-5, FR-9 | Auto-sort keeps canvas-linked files (same as the report), waits for a single owner folder, keeps files already in place | unit | pass |
| T-18 | FR-14 | Preview kind comes from the extension, any case; no extension → other | unit | pass |
| T-19 | FR-14 | Stepping through a group wraps at both ends; one file stays put | unit | pass |
| T-20 | FR-10, FR-14 | Sizes read as KB, MB, GB | unit | pass |
| T-21 | FR-15 | Line diff: a change and an append show with 1 line of context, unchanged runs fold, identical text folds to one gap, an over-cap diff returns null | unit | pass |
| T-22 | FR-15 | UTF-8 (Thai) reads as text; PNG bytes and invalid UTF-8 don't; byte compare on equal, different and different-length buffers | unit | pass |
| E-1 | FR-8, §7 | Move 644 files on the vault copy: resolved asset links 553 → 553, unresolved 81 → 81 | e2e | pass |
| E-2 | FR-8 | Undo: 594 loose files back, empty folders removed, links unchanged | e2e | pass |
| E-3 | FR-6, FR-10 | Group select moves a row to another group; folder edit saved and shown | e2e | pass |
| E-4 | FR-6, NFR-2 | Real drag-and-drop onto "Not linked"; search filters rows | e2e | pass |
| E-5 | FR-9 | New file + note linking it → moved to `Assets/Note/Work/`, link follows | e2e | pass |
| E-6 | FR-11, FR-12 | First snapshot of 1,300 files ~10 s; deleted file listed and restored, same size | e2e | pass |
| E-7 | FR-13 | Note v1 → v2, restore earlier version → content is v1 | e2e | pass |
| E-8 | FR-11 | 1.2 GB video not in the history with the 100 MB limit | e2e | pass |
| E-9 | FR-12 | Mock vault, history on, sort 82 files: "Restore a deleted file" lists 0; delete one file: lists only it | e2e | pass |
| E-10 | FR-13 | File edited before the sort, moved, edited twice: restoring the pre-move version puts "ORIGINAL" into the file at its new path; no copy at the old path | e2e | pass |
| E-11 | FR-5, FR-9 | New file linked by a note and a canvas stays in the heap after auto-sort settles | e2e | pass |
| E-12 | FR-15 | Mock vault, history on: a note edited twice; the older version shows −3/+3 lines (April/Monday/Action out, March/Friday/Budget back); Restore writes the old text | e2e | pass |
| E-13 | FR-15 | The newest version equals the file: "same" message, Restore disabled. A PNG with a trimmed version: "Not a text file", 145 KB then vs 146 KB now | e2e | pass |
| E-14 | README | README rendered in Obsidian: the old relative logo path resolves to `app://obsidian.md/docs/...` and fails; the new raw.githubusercontent.com URL loads | e2e | pass |

E-1 to E-8 ran on the build before the review fixes (commit 83bcaa2). E-9 to E-11 ran on this branch after them,
in a separate Obsidian instance on the mock vault. Not run end to end: item 3 (quitting Obsidian in the middle of
a run), and E-1 to E-8 again on the copy of the real vault.

## Git checks

Run against a temporary repo with the plugin's exact git invocation (`--git-dir`/`--work-tree`, same `-c` flags):
commit, move, commit, then the plugin's commands.

| Test | Requirement | Scenario | Result |
|---|---|---|---|
| G-1 | FR-12 | 3 files moved + 1 deleted in one commit: `--no-renames` lists 4, `-M` lists only the deleted one. 1,500 moves in one commit: `-M` lists 0 | pass |
| G-2 | FR-13 | After a move, `checkout <oldest> -- <current path>` fails with "pathspec did not match"; `show <oldest>:<path in that commit>` returns the old bytes | pass |
| G-3 | FR-11 | `diff --cached --quiet` after `add --all`: no commits + staged file → 1, no commits + nothing → 0, committed + no change → 0, edit → 1, delete → 1 | pass |
