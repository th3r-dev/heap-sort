Fixes from the Obsidian community review.

- **No Node.js imports on mobile.** The git history code no longer imports Node's `child_process`, `fs`, `os` or `path`. It loads them only in the desktop app. On a phone, sorting works as before and history stays off.
- **What the plugin reads**, now in the README: every file path and size in the vault (to find attachments), Obsidian's link index, canvas files, and with history on, the vault through git into `~/.heap-sort/`. Nothing is sent over the network.

heap-sort is open source under GPL-3.0.
