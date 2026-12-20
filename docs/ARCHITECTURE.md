# Architecture and technology decisions

## Why TypeScript (not Flutter)
The brief suggested Flutter "or another suitable framework" and asked for the most reliable, maintainable choice.
TypeScript + React + Vite was chosen because:
* One codebase runs as a PWA, a Windows app (Electron) and an Android app (Capacitor) — the shared core is ~100 %.
* The heavy requirements (PDF, DOCX, ZIP, canvas graphics, Google APIs) have mature free libraries (`jspdf`, `docx`, `jszip`, canvas).
* The core can be unit-tested headless in Node (23 tests) and the UI end-to-end in a real browser.
* Flutter's SDK could not be installed in the build environment used for this project, so a Flutter app could not have been compiled or tested there.

Deviations from the suggested list, stated plainly:
* **Local DB = IndexedDB, not SQLite.** Same offline guarantees inside Electron/Android WebView, no native module. All access goes through the `Store` interface (`store.ts`); an SQLite (e.g. `sql.js`/Capacitor SQLite) implementation can be dropped in without touching the rest.
* **Cloud API = Google Apps Script web app, not OAuth + Sheets REST from the client.** This is what lets the app hold *no* Google secrets: the admin deploys the script from their own account and pastes URL + token into the app. Quotas are the admin's own free Apps Script quotas.
* **Anatomy = layered 2D SVG** with a modular layer registry; no 3D engine/models are bundled (no licensed models available). See "Extending anatomy".
* No Python: PDF generation runs in-app so it works offline on every platform.

## Layers
```
UI (React)            src/ui/*            views, admin, editors
 └─ Repo              src/core/repo.ts    single write path: history, tombstones, publish rules, dirty flags
     ├─ Store         src/core/store.ts   IndexedDB | Memory (tests)
     ├─ Search        src/core/search.ts  bilingual, relationship groups
     ├─ Package       src/core/package.ts ZIP export/import + validation
     ├─ Exporters     src/core/exporters.ts, studio.ts
     └─ SyncEngine    src/core/sync.ts  ⇄ Transport (AppsScript | Memory)  ⇄ gas/Code.gs ⇄ Sheet + Drive
```

## Data model
* Every record: `{ id (UUID), type, status, review, categoryIds, data, rev, createdAt, updatedAt, updatedBy, deleted? }`.
* `data` is described by `TYPE_DEFS` (schema.ts). Bilingual fields are `{en, sw}` — **independent** values. Missing language ⇒ the UI shows "not available in this language"; nothing is machine-translated.
* Relationships are `refs` fields holding record ids, edited by the administrator. "Related" on a page = forward links + backlinks; the app never infers medical relationships.
* Custom fields are stored in settings and merged into the schema at runtime (editor, exports, search all pick them up).
* IDs never come from row numbers. Structural defaults use stable slugs (`cat-blood`, `book-ch-3`) so independent installs merge instead of duplicating.

## Sync strategy
Google Sheets is a **sync target**, never queried live by the UI.
* Local → cloud: `push(items with expectedServerRev)`. The script rejects any item whose cloud revision moved → *conflict*, never an overwrite.
* Cloud → local: `pull(cursor)` pages (200/page) by a global monotonic `seq`.
* Both sides changed ⇒ both versions kept, conflict queued for the admin (keep mine / use cloud).
* Deletes are tombstones (propagate, recoverable).
* Pushes are batched (100), retried with exponential back-off; auth/schema errors are not retried. Offline ⇒ edits queue (`syncmeta.dirty`) and nothing is lost.
* Integrity: after each sync the client compares count + SHA-256 of sorted `id:serverRev` lines with the cloud.
* First connection: **every** local record is flagged dirty and uploaded; the wizard reports verified counts. Local data is never deleted by sync.
* Media: bytes → Drive via the script (base64, ≤ ~40 MB per file); Sheets stores only `driveFileId` + metadata.
* Sheet layout: one tab per content type + Languages, Application Settings, Content History, Synchronization Log. Each row = readable columns (`id,type,status,title_en,title_sw,updatedAt,deleted,serverRev,seq`) + the full record JSON split across `json_1..4` (cells cap at 50 000 chars).

## Package format (`*.hpkg.zip`)
```
manifest.json         format, formatVersion, appVersion, counts, sha256 of every file, media ids
data/<type>.json      records
media/<media id>      raw files
config/config.json    nav, home, branding, custom fields   (never Google credentials / passcode)
```
Import validates: ZIP readable, manifest, format version, every checksum, duplicate ids, malformed records, missing media. Then **merge** (keep newer / keep mine / package wins) or **replace** (auto-backup returned first; absent records go to recoverable trash).

## Extending anatomy
`src/anatomy/layers.tsx` defines `LAYERS` and `SHAPES` (original artwork). A shape id is linked to a record through the record's *Diagram shape id* field. To add structures: add an SVG shape + a `SHAPES` entry. To add a 3D viewer: render it in `views.tsx → Anatomy`, keep the same shape-id ↔ record link, and load only models whose licence permits redistribution.
