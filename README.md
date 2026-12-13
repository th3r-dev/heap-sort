<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/th3r-dev/heap-sort/main/docs/assets/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/th3r-dev/heap-sort/main/docs/assets/logo-light.svg" alt="heap-sort" width="310" height="64">
  </picture>
</h1>

<p align="center">
  <a href="https://github.com/th3r-dev/heap-sort/releases/latest"><img alt="release" src="https://img.shields.io/github/v/release/th3r-dev/heap-sort?sort=semver&label=release&color=8B6CEF"></a>
  <a href="https://github.com/th3r-dev/heap-sort/actions/workflows/ci.yml"><img alt="ci" src="https://img.shields.io/github/actions/workflow/status/th3r-dev/heap-sort/ci.yml?branch=dev&event=push&label=ci"></a>
  <img alt="obsidian" src="https://img.shields.io/badge/obsidian-%E2%89%A51.15-483699?logo=obsidian&logoColor=white">
  <img alt="sorted in" src="https://img.shields.io/badge/sorted%20in-O(n%20log%20n)-informational">
  <a href="https://github.com/th3r-dev/heap-sort/blob/main/LICENSE"><img alt="license" src="https://img.shields.io/badge/license-GPL--3.0-blue"></a>
</p>

Your attachments folder is a heap. This sorts it.

heap-sort moves each attachment into a folder that mirrors the folder of the note that uses it: an image
linked from `Projects/Atlas/Kickoff.md` goes to `Assets/Projects/Atlas/`. It shows you the plan first, and
every link still works after the move.

<p align="center"><img src="https://raw.githubusercontent.com/th3r-dev/heap-sort/main/docs/report.png" alt="The attachment report: 82 files to move, groups per note folder with their destination folders" width="720"></p>

## What it does

- **Report.** Run "Open attachment report" (or the folder-tree ribbon icon). You get counts for files to
  move, in place, used by several folders, not linked, and name clashes. Below them, one group per note folder.
- **Change the plan.** Drag a file onto another group, or use the row's move button to pick one. Click a
  group's folder to rename it. Untick a file to leave it where it is. Search finds any file by name.
- **Quick look.** Click a file's type icon to see it before it moves: images, video, audio and PDFs show
  in place, with its size and folder. ← and → step through the rest of the group. Open takes you to the file.
- **Move.** Files are moved with Obsidian's own rename, so links update as they would if you dragged
  the file yourself. Nothing is overwritten or deleted. Folders left empty go to the trash.
- **Undo.** "Undo last sort" moves every file back.
- **Two layouts.** Central puts files in `Assets/<note folder>/`. Beside the note puts them in
  `<note folder>/_assets/`. Switch in the report or in settings.
- **New files.** Once a note links a new attachment and the file has stopped changing for 5 s, it moves
  to that note's folder. Turn this off in settings.
- **Kept where they are:** files used by a canvas, and files whose name is already taken at the target.

## History (optional)

Turn on **Keep history** to save versions of the vault with git:

- "Restore a deleted file" lists every file deleted since history started. Pick one to bring it back.
- "Restore this file from history" (also in a file's right-click menu) brings back an earlier version.
  Pick one and you first see what restoring changes: the lines it removes and brings back for a note, the
  size then and now for an image or other file.
- A snapshot is taken after changes stop for 60 s, and before and after every sort.
- The repository is in `~/.heap-sort/`, one per vault, outside the vault. A vault synced with Google
  Drive, iCloud or Dropbox never contains a `.git` folder that sync could break.
- Files over 100 MB are skipped by default, because each saved file takes its size again on disk.

The first snapshot reads every file in the vault. If the vault is in a cloud folder that streams files
on demand, that downloads all of them.

Needs git (`git --version`) and the desktop app. On a phone or tablet the history settings and commands are hidden,
even when the setting syncs over from a computer.

## What it reads

- **Every file path and size in the vault** (`vault.getFiles()`), to find the attachments, the notes and
  canvases that link them, and to skip big files in the history. Nothing leaves your computer: no network
  calls, no telemetry.
- **Links between notes**, from Obsidian's own link index.
- **Canvas files**, to keep the attachments they show in place.
- With history on: the vault folder, through git, into `~/.heap-sort/`.

Files are only moved through Obsidian's rename, so links update. Nothing is overwritten or deleted.

## Mobile

Works on iPhone, iPad and Android: the report, drag and drop, moving, undo and sorting new attachments.
History is desktop only (phones have no git).

## Changes

What changed in each release: [CHANGELOG.md](https://github.com/th3r-dev/heap-sort/blob/main/CHANGELOG.md).

## Install

In Obsidian: Settings → Community plugins → Browse, search for **heap-sort**, install, enable.

Before it's listed there, copy `main.js`, `manifest.json` and `styles.css` from a
[release](https://github.com/th3r-dev/heap-sort/releases) into `<vault>/.obsidian/plugins/heap-sort/`,
then enable it in Settings → Community plugins.

## Develop

```sh
npm install
npm test          # planner and history helpers
npm run lint      # same rules as the community review
npm run build
```

Release: write `RELEASE_NOTES.md` on `dev`, then run **Actions → start release** (patch, minor or major).
It bumps `package.json`, `manifest.json` and `versions.json` on `dev` and opens the release PR into `main`;
merging it publishes the release. Locally, `npm version patch` does the same bump.

Spec: [SRS.md](SRS.md). Tests: [TEST_PLAN.md](TEST_PLAN.md).

## License

[GPL-3.0](LICENSE). Use it, change it, share it. If you share a changed version, or code built on this one,
share its source under the same license.
