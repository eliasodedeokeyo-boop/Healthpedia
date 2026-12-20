# Testing report

Run on 2026-12-20 in the build workspace (Node 22, headless Chrome).

## Automated unit/integration tests — `npm test` → 23 passed, 0 failed
| Area | What is proven |
|---|---|
| Repository | create/edit/duplicate/soft-delete/restore, version history + revert, publish blocked without references, data persists across a restart (IndexedDB re-opened), structure install idempotent (21 categories, 18 nav items) |
| Bilingual & search | "moyo" finds Heart, "heart" finds Moyo, Swahili phrase finds disease; body-text hits; missing translation detected (not auto-translated); admin-set relationships + back-links |
| Packages | full round trip into a fresh install (records, media bytes, config); Google token **not** exported; re-import is a no-op; tampered file, non-ZIP, newer format version, duplicate ids all rejected/flagged; merge keeps newer local edit; replace returns a backup and soft-deletes (recoverable); selective export pulls linked references/categories |
| Sync engine (against an in-memory server with the same semantics as `Code.gs`) | initial transfer uploads everything and the checksum verifies; second device downloads it; offline edits queue and nothing is lost; transient 503s retried; concurrent edits → conflict, neither side overwritten, both resolutions work; deletions propagate; media goes to "Drive" and is downloaded on demand; 250 records pushed in 3 batches and pulled in pages; HTTP/auth errors mapped |
| Exports | PDF (en/sw/both) valid `%PDF`; DOCX opens as ZIP and contains text; HTML flags missing Swahili; CSV/JSON; 400 records → one PDF with all entries; summary mode keeps safety fields |
| Studio | slides built only from filled fields; no Swahili text ⇒ no Swahili slide; sentence-boundary splitting |

## Browser end-to-end (headless Chrome, `tests/e2e/*.py`, no page errors)
Setup wizard → starter drafts → publish from admin → anatomy diagram click shows organ info and all layers render → create disease in editor → reload and data persists → Swahili search → switch language → export PDF (downloaded; opened & inspected visually: cover, contents, safety styling, references) → social studio slide rendering (inspected visually) → package download → Google, Library, Quiz pages load. Mobile (390 px) layout checked for menu and anatomy.

## NOT tested (be aware)
* `gas/Code.gs` against real Google servers (no Google access in the build environment). Its protocol and conflict rules are mirrored by `MemoryTransport` and tested, but the script itself needs a first-run check — INSTALL §D, then "Test", "Initialize", "Transfer everything & verify"; a mismatch is reported in the UI.
* The Windows installer and Android APK builds (CI workflow provided; not executed here). Android file export (Capacitor Filesystem/Share) is untested on a device.
* Sync of very large media (> ~40 MB) and real Google quota behaviour.
* Accessibility audit, screen-reader pass, and security review/penetration test.
* Medical content accuracy: only the starter drafts exist; they are unreviewed.
