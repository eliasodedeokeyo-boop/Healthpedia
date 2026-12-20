# Database structure

## Local (IndexedDB database `healthpedia`)
| Store | Key | Content |
|---|---|---|
| records | uuid | every content record incl. tombstones |
| history | uuid | snapshot per save (version history) |
| settings | `app`,`nav`,`home`,`customFields` | configuration (sync URL/token and passcode hash live here, device-local) |
| syncmeta | record id | `{dirty, serverRev, syncedAt}` |
| conflicts | record id | local record + cloud copy awaiting a decision |
| synclog | id | sync/error log |
| blobs | media id | media bytes |
| progress, bookmarks | various | quiz stats, reading position, bookmarks (device-local) |

## Record types and fields
Authoritative list: `src/core/schema.ts` (`TYPE_DEFS`). Summary:
disease (40+ fields incl. all 30 required sections + evidence + links), anatomy, organ, physiology, biochemistry, food, herb, vitamin, mineral, supplement, medicine, chapter, quiz, reference, media, category.
Field kinds: `bi-text | bi-long | bi-list` (`{en,sw}`), `text | number | select | bool`, `refs` (array of ids), `evidence` (A–E).

## Google Sheet
Tabs: Diseases, Anatomy, Organs, Body Systems, Physiology, Biochemistry, Foods, Herbs, Vitamins, Minerals, Supplements, Medicines, Educational Chapters, References, Quizzes, Media Metadata, Languages, Application Settings, Content History, Synchronization Log.
Content tabs columns: `id | type | status | title_en | title_sw | updatedAt | deleted | serverRev | seq | json_1 | json_2 | json_3 | json_4`.
The `json_*` columns hold the full record (authoritative). Do not hand-edit `serverRev`, `seq` or `json_*`; edit through the app. Title/status columns are for browsing in the Sheet.

## Relationships
`record.data.<refsField> = [ids]`. Examples: disease.minerals → mineral ids; disease.anatomyRefs → organ/anatomy ids; any.references → reference ids; anatomy.diseases; quiz.about; chapter.parent.
