# Healthpedia

Offline-first human health, anatomy, nutrition and natural-health **education platform** — English + Kiswahili.
One TypeScript codebase → web/PWA, **Windows** (Electron) and **Android** (Capacitor).
Free stack: no Firebase, no paid hosting. Cloud = *your* Google Sheet + Drive through a small Apps Script.

> Educational reference only. It does not diagnose, prescribe or replace a health professional.
> **The application ships with structure, not medical knowledge** (see "Content" below).

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # 23 automated tests (core engine)
npm run build        # production build in dist/ (also an installable offline PWA)
```

First launch shows a setup wizard (language → usage mode → admin passcode → optional starter drafts).
Administrator tools: sidebar ▸ **Administrator**.

## What is in the box

| Area | Where |
|---|---|
| Content model (16 types, bilingual fields, evidence A–E) | `src/core/schema.ts` |
| Local database (IndexedDB), history, soft-delete, publish checks | `src/core/store.ts`, `repo.ts` |
| Bilingual search + admin-managed relationships | `src/core/search.ts` |
| Portable database packages (validate / merge / replace) | `src/core/package.ts` |
| Google Sheets/Drive sync engine + conflict handling | `src/core/sync.ts`, `gas/Code.gs` |
| PDF / DOCX / HTML / CSV / JSON export | `src/core/exporters.ts` |
| Social media studio (PNG/JPG/PDF/ZIP) | `src/core/studio.ts` |
| User app, admin dashboard, anatomy explorer | `src/ui/*`, `src/anatomy/layers.tsx` |
| Windows / Android packaging + CI | `desktop/`, `capacitor.config.json`, `.github/workflows/build.yml` |

Docs: [ARCHITECTURE](docs/ARCHITECTURE.md) · [INSTALL](docs/INSTALL.md) · [ADMIN MANUAL](docs/ADMIN_MANUAL.md) · [DATABASE](docs/DATABASE.md) · [TESTING](docs/TESTING.md) · [CHECKLIST](docs/CHECKLIST.md)

## Content

Created automatically: 21 body-system categories (EN+SW), the 18 menu sections, and the 4-part / 20-chapter book outline (empty drafts).
Optional "starter drafts": 8 organs + magnesium, all *draft + unreviewed*, English text, with an NIH ODS reference — they show how records work.
**You (or reviewers you trust) write and verify the rest.** Publishing disease/herb/vitamin/mineral/supplement/medicine/food records is blocked until a reference is attached.
Swahili medical terminology should be checked by a native-speaking health professional.

## Building installers

Windows `.exe` and Android `.apk` are built by GitHub Actions (`.github/workflows/build.yml`) — push to GitHub, open **Actions ▸ build**, download the artifacts. See docs/INSTALL.md for local builds.
