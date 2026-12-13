# SRS: heap-sort

## 1. Purpose
The vault's `Assets/` folder holds about 690 files (7.1 GB) in one flat folder. Files are named
`<note>-<timestamp>.webp` by Image Converter, so finding the files that belong to one note means
scrolling the heap. heap-sort answers one question: can a plugin sort that heap into folders by the
note that uses each file, show the plan before anything moves, and move the files without breaking
a link? It must also keep new attachments sorted after that.

## 2. Scope
- In scope: git history per vault (snapshots, restore a deleted file, restore a file version); a report modal (summary, groups, drag a file to another group, edit a group's folder,
  search, move, undo); two layouts (central `Assets/<note folder>` or beside the note
  `<note folder>/_assets`); auto-sort of new attachments once a note links them.
- Out of scope: renaming files, deleting files, de-duplicating by content, compressing media,
  syncing with Google Drive (the vault already lives there).

## 3. Background / prior art
- `app.fileManager.renameFile` moves a file and updates every link to it, following the user's
  "Automatically update internal links" setting. Links never get rewritten by hand-written regex.
- `metadataCache.resolvedLinks` (source → destination → count) already maps notes to the files they
  link. Inverting it gives each file's owners at no parsing cost.
- Core Obsidian can only place attachments per folder ("in subfolder under current folder"), not by
  owner note. Community plugins that do this (Attachment Management, Custom Attachment Location)
  were ruled out by the user: no new community plugin, so this one is self-built.
- Known failure modes: a target with the same name already there; a file still being written (cap-sort
  streams recordings to disk); canvas links that link-updating may not rewrite; a file with
  several owners in different folders.

## 4. Functional requirements
- FR-1: The planner shall assign each scanned file to exactly one group: `note:<folder>` when all
  linking notes share one folder, `shared` when they span folders, `unused` when nothing links it.
- FR-2: A group's target folder shall be `<heap>/<note folder>` in central mode and
  `<note folder>/<sub>` in beside mode, with `<heap>/_shared` and `<heap>/_unused` for the two
  special groups. A saved per-group folder overrides this.
- FR-3: A file already in its target folder shall be counted as "in place" and not moved.
- FR-4: The planner shall mark a move as a conflict and skip it when the target path already exists
  or an earlier file in the same run already takes that path (first one wins).
- FR-5: Files linked from a `.canvas` file shall be kept where they are.
- FR-6: A pin (file path → group) shall put the file in that group instead of its own; dragging a file to another
  group in the modal creates that pin.
- FR-7: The scan shall cover non-note files under the heap folder plus any folder named `<sub>`.
- FR-8: Moving shall use `fileManager.renameFile`, create missing folders, never overwrite, remove
  folders left empty under the heap, and record the run so "Undo last sort" moves every file back.
- FR-9: With auto-sort on, a file created after start-up shall be moved to its group's folder once a
  note links it, if it is in the `note:` group and has not changed for 5 s.
- FR-11: With history on, the plugin shall commit the vault to a git repository kept outside the vault
  (`~/.heap-sort/<vault>-<hash>.git`), one per vault, after changes go quiet for N seconds (default 60),
  before and after every sort and undo, and skip files over a size limit (default 100 MB) plus `.trash/`
  and the workspace layout files.
- FR-12: "Restore a deleted file" shall list every file deleted since history started that doesn't exist
  now, and bring the chosen one back as it was just before deletion.
- FR-13: "Restore this file from history" shall list the file's saved versions and restore the chosen one,
  snapshotting first so the restore itself can be undone.
- FR-10: The modal shall show the counts and sizes for to-move, in place, shared, unused and conflicts,
  filter rows by name, and let each group's folder be edited in place.
- FR-14: Clicking a row's type icon shall open a preview of that file (image, video, audio or PDF, else a
  "no preview" box; a file that fails to load or no longer exists gets a message, not a broken element),
  show its size and folder, step to the other files in the group with ← → (wrapping), and open the file.
- FR-15: Picking a version in "Restore this file from history" shall show what restoring would change before
  it changes anything: for text (valid UTF-8, no NUL) a line diff from the current file to that version with
  unchanged runs folded to 3 lines of context; for other files, or a diff too big to compute, the size then
  and now. Restore shall be disabled when the version's bytes equal the current file's.

## 5. Non-functional requirements
- NFR-1: Planning 1,000 files with 600 notes takes under 100 ms (pure function, no I/O).
- NFR-2: Every drag action has a keyboard path (a per-row group select). Controls have labels.

## 6. Assumptions
- Name: `heap-sort`, a pun on the sorting algorithm, matching `cap-sort`. Same org (`th3r-dev`),
  same tooling, same dev → main release flow.
- Repo created private; flip to public before submitting to the community directory.
- Default heap folder = Obsidian's attachment folder setting when it is a plain path, else `Assets`.
- Default mode = central, because it keeps one place to look and keeps note folders clean;
  beside mode is one toggle away (the user asked for both).
- Root-level notes map to `<heap>/_root` (central) or `<sub>` (beside).
- Shared and unused files are never auto-sorted; only the report moves them.
- History is off by default: the first snapshot reads every file, which on a streamed Google Drive
  folder would download the whole vault. The user turns it on once.
- History is built in rather than taken from the Obsidian Git community plugin (the user allowed that if it
  got big; it stayed about 150 lines). Obsidian Git keeps `.git` inside the vault, where Google Drive
  sync can corrupt it, and it has no "restore a deleted file" picker.
- Council ran as the no-subagent fallback (one pass, five lenses) to keep cost down; see §8.

## 7. Success criteria
On a copy of the real vault, the report shows the plan, a run moves the files, the count of
unresolved embeds before and after is the same, and undo restores every original path.

## 8. Council review
- Contrarian: moving 7 GB on a Google Drive folder could thrash sync. → Accepted: moves are renames
  (no copy), and the report shows the count first; done in one run, not per file over days.
- First principles: the real need is finding a note's files. → Accepted: search box and group-by-note
  are the core; the move is the means.
- Expansionist: dedupe and compress big videos. → Rejected for this PoC (out of scope, §2).
- Outsider: "shared/unused" jargon. → Accepted: labels say "Used by several folders" and "Not linked".
- Executor: canvas links and half-written recordings are the two ways to lose data. → Accepted:
  FR-5 and the 5 s stability rule in FR-9.
- Verdict: build it. First move: the pure planner with tests.
