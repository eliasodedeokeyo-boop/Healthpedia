# Feature checklist (honest status)

✅ working and tested · 🟡 working, limited · ⬜ not done

## Foundation
- ✅ Shared codebase; web/PWA; Windows (Electron) and Android (Capacitor) wrappers + CI (🟡 installers not built in the dev environment)
- 🟡 Local DB: IndexedDB (not SQLite) behind a swappable `Store` interface
- ✅ English/Kiswahili UI + independent bilingual content, missing-translation notices
- ✅ 18 configurable menu sections (enable/rename/reorder/add)

## User app
- ✅ Home, Browse (+body-system, category, nutrient sort filters), detail pages with sections, evidence badges, safety styling, emergency banner, references, related records
- ✅ Global bilingual search; bookmarks; reading resume; body systems; nutrition hub
- ✅ Book reader (parts/chapters/sections, TOC, glossary, prev/next, bookmark, resume)
- ✅ Quizzes: MCQ, true/false, flashcards, difficulty, topic filter, local progress, repeat missed; 🟡 "anatomy identification" is a multiple-choice question type
- ✅ Settings: language, theme, font size, offline storage, backup/import, sync status
- 🟡 Anatomy: layered 2D SVG (skeleton, muscles, organs, vessels, nerves), select, zoom, opacity, normal-vs-disease comparison panel with tint
- ⬜ True 3D rotation, organ cross-sections, playable animations (a record can embed images/videos from Media; no 3D/animation engine is bundled)
- ⬜ Settings: content-visibility and download-preference options

## Administrator
- ✅ Passcode (PBKDF2) · CRUD · duplicate · publish/unpublish/archive · trash/restore · search/filter · version history/revert · review status · translation status · publish checks
- ✅ Link pickers, references manager, custom fields, nav/home/branding/disclaimer editors, media manager
- ✅ Export centre (PDF/DOCX/HTML/CSV/JSON; language/cover/TOC/refs/page numbers/header/footer/font/size/orientation/summary)
- 🟡 PDF/DOCX "include images/diagrams" not implemented (text documents)
- ✅ Social studio: 10 templates, 6 formats, edit slides, PNG/JPG/PDF/ZIP, brand/logo/colours/font, disclaimer
- 🟡 Studio: background *images* and free text positioning not implemented (colour backgrounds, fixed layout)
- ✅ Package export/import with validation, merge/replace/selective, never-destructive

## Google
- ✅ Apps Script backend (tabs, stable ids, revisions, conflicts, Drive upload/download, token auth) · client sync engine · initial full transfer + verification · auto/manual sync · offline queue · retry/back-off · batching · status indicator · logs · conflict UI
- 🟡 Account connection = deploy your own Apps Script (no OAuth client in the app by design); "select existing Sheet" = the Sheet the script is attached to
- 🟡 Drive: upload/download/preview; replacing a file = upload new; deleting a media record does not delete the Drive file; Drive-side backup/restore not implemented (use packages)
- ⬜ Real-Google verification still to be done by you (see TESTING)

## Content
- ✅ Categories, menu, book outline created automatically
- 🟡 Medical knowledge: only 8 organs + magnesium draft starter; everything else must be authored and reviewed
