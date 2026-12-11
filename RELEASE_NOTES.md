First release. heap-sort is open source under GPL-3.0.

![heap-sort](https://github.com/th3r-dev/heap-sort/raw/main/docs/assets/social-preview.png)

## What's in it

- **Attachment report.** See where every file would go, one group per note folder. Drag a file to another group or use its move button, rename a group's folder, search, then move. Links are kept.
- **Two layouts.** Central (`Assets/<note folder>`) or beside the note (`<note folder>/_assets`).
- **New attachments sorted** once a note links them. Files used by a canvas stay where they are.
- **Undo the last sort**, even if Obsidian closed during the run.
- **Logo, GitHub and Sponsor links** in the report and in settings; the heap mark is the ribbon icon.
- **Optional git history per vault**, kept outside the vault in `~/.heap-sort/`: restore deleted files and earlier versions, also after a file was moved.

## Evidence

| Before the design pass | After |
|---|---|
| ![before](https://github.com/th3r-dev/heap-sort/raw/main/docs/evidence/before.png) | ![after](https://github.com/th3r-dev/heap-sort/raw/main/docs/evidence/after.png) |
| **Move a file to another group** | **Narrow window** |
| ![move menu](https://github.com/th3r-dev/heap-sort/raw/main/docs/evidence/move-menu.png) | ![narrow](https://github.com/th3r-dev/heap-sort/raw/main/docs/evidence/narrow.png) |

Screenshots are from a mock vault. Checks for this release: `npm ci` (0 vulnerabilities), lint with no warnings, 17/17 unit tests, build. Git behaviour was checked against a temporary repo, and the plugin was tested end to end in a separate Obsidian instance. Details: [TEST_PLAN.md](https://github.com/th3r-dev/heap-sort/blob/main/TEST_PLAN.md).

## License

GPL-3.0: if you share a changed version, share its source under the same license.

## Known limits

- Names that differ only by case (`A.png` and `a.png`) aren't flagged as a clash yet.
- History is off by default. Its first snapshot reads every file in the vault, which downloads all of them if the vault is in a cloud folder that streams files on demand.
