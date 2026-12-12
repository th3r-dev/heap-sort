# Changelog

Every release of heap-sort and what changed in it. Newest first.

## 0.2.0

- **Version view.** Picking a version in "Restore this file from history" opens it before anything changes. For text files you see the lines that restoring removes and brings back, with unchanged lines folded. For other files you see the size then and now. Restore is off when the version matches the current file.
- **Logo in Obsidian.** The README's logo and screenshot use full URLs, so they show in Obsidian's plugin browser too.
- **Changelog.** This file.

## 0.1.3 · 2026-12-12

- **Quick look.** Click a file's type icon in the report to preview it: images, video, audio and PDFs, with its size and folder. Other files, and files that can't be read, get a plain message.
- ← and → step through the group, wrapping at the ends. Open takes you to the file.

## 0.1.2 · 2026-12-11

- **Mobile support.** The report, drag and drop, moving, undo and sorting new attachments work on iPhone, iPad and Android.
- **History stays on the computer.** The history settings and commands are hidden on phones and tablets, even when "Keep history" syncs over from a computer.

## 0.1.1 · 2026-12-11

- **No Node.js imports on mobile.** The history code loads `child_process`, `fs`, `os` and `path` only in the desktop app.
- **What the plugin reads**, added to the README.

## 0.1.0 · 2026-12-11

First release.

- Attachment report: one group per note folder, drag files between groups, rename a group's folder, search, then move with links kept.
- Two layouts: central (`Assets/<note folder>`) or beside the note (`<note folder>/_assets`).
- New attachments sorted once a note links them. Files used by a canvas stay where they are.
- Undo the last sort, even if Obsidian closed during the run.
- Optional git history per vault, kept outside the vault in `~/.heap-sort/`: restore deleted files and earlier versions.
