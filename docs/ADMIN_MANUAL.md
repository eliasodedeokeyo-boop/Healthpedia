# Administrator manual

**Open:** sidebar ▸ *Administrator*. Set a passcode first (Security tab). The passcode is a convenience lock on that device.

## Writing content
Content ▸ pick a type ▸ **+ New**. Each field has English and Kiswahili boxes — fill either or both. Lists: one item per line.
* **Save** keeps a draft. **Save & publish** makes it visible to users.
* Medical types (disease, herb, vitamin, mineral, supplement, medicine, food) **cannot be published without at least one reference** (can be switched off in Branding & PDF). Warnings (no evidence class, unreviewed, one language missing, herb without safety text) ask for confirmation.
* Right-hand panel: review status, translation completeness, body-system categories, **version history with Revert**.
* *Relationships*: use the link pickers (e.g. disease ▸ Relevant minerals). Only links you add appear to users — plus automatic back-links (a mineral shows diseases that cite it).
* References are records: Title, authors, date, source, DOI, URL, evidence class, *verified* tick, *outdated* tick. "+ New reference" inside any picker creates one quickly. Tick *verified* only after you opened the source.
* Evidence classes: A strong clinical · B moderate · C preliminary · D traditional only · E unsupported/contradicted.
* Safety fields (red) are never dropped from summaries/exports.
* Delete = move to **Trash** (Content ▸ Trash ▸ Restore). Archive hides without deleting.

## Body-system categories, chapters, quizzes
They are content types too: Content ▸ *Body Systems* (create/rename/reorder with the Order field), *Medical Library* (Level: part/chapter/section/subsection; Parent = parent record id; Order), *Quizzes*.
Quiz "Correct option" = number of the right line in *Answer options*; true/false uses `true`/`false`.

## Media
Media tab ▸ upload images/video/PDF. Put the media's id (shown on its card) into a herb's *Photograph media ids* or an anatomy record's *animation* field. Files sync to Drive when connected.

## Customising
* **Navigation & home**: show/hide, rename (EN/SW), reorder, add sections; hero text; featured records.
* **Custom fields**: add fields to any type; they appear in the editor, exports and search.
* **Branding & PDF**: name, logo, colours, font, disclaimer (EN/SW), PDF defaults.

## Export centre
Choose types / body system / individual records ▸ format (PDF, DOCX, HTML, CSV, JSON) ▸ language (EN, SW, both), cover, contents, references, page numbers, header/footer, font size, page size, orientation, detailed or summary. Missing translations are printed as "[Not available in …]".

## Social studio
Pick template ▸ source record ▸ language ▸ *Generate*. Slides come **only** from filled fields (empty field = no slide; no Swahili text = no Swahili slide). Edit every slide, reorder, add/remove, then export PNG/JPG/PDF/ZIP. "Medical fact" and "Myth vs evidence" start blank — you write them (cite sources!). Disclaimer is stamped on each slide.

## Backup, packages, restore
*Backup & packages* ▸ Create package (everything or selected types/systems, with/without media). Import shows a validation report; choose merge or replace. Replace always downloads a backup first and moves absent records to Trash.

## Google connection
See INSTALL §D. Conflicts (same record edited on two devices) appear under *Conflicts* with both versions' timestamps and changed fields — choose which to keep. Sync log lists every sync/error.
