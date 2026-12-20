import { Lang, RecordBase, TYPE_DEFS, ContentType, CONTENT_TYPES } from './schema';
import { Repo } from './repo';
import { normalize } from './util';

export interface Hit { record: RecordBase; score: number; matched: string[] }

function flatten(v: any): string[] {
  if (v == null) return [];
  if (typeof v === 'string') return [v];
  if (typeof v === 'number') return [String(v)];
  if (Array.isArray(v)) return v.flatMap(flatten);
  if (typeof v === 'object') return Object.values(v).flatMap(flatten);
  return [];
}

/**
 * Search is bilingual by design: every query is matched against BOTH language fields,
 * so "moyo" finds Heart and "heart" finds Moyo regardless of the interface language.
 * Title hits outrank body hits; whole-word hits outrank substrings.
 */
export function search(repo: Repo, query: string, opts: { types?: ContentType[]; publishedOnly?: boolean; lang?: Lang; categoryId?: string } = {}): Hit[] {
  const q = normalize(query);
  if (!q) return [];
  const terms = q.split(' ');
  const types = opts.types ?? CONTENT_TYPES.filter(t => t !== 'media' && t !== 'category');
  const hits: Hit[] = [];
  for (const r of repo.all()) {
    if (!types.includes(r.type)) continue;
    if (opts.publishedOnly && r.status !== 'published') continue;
    if (opts.categoryId && !r.categoryIds.includes(opts.categoryId)) continue;
    const def = TYPE_DEFS[r.type];
    const titleText = normalize(flatten(r.data[def.titleKey]).join(' '));
    let score = 0; const matched = new Set<string>(); let all = true;
    for (const term of terms) {
      let s = 0;
      if (titleText === term) s += 100;
      else if (titleText.split(' ').includes(term)) s += 40;
      else if (titleText.includes(term)) s += 20;
      if (s === 0) {
        for (const f of repo.fields(r.type)) {
          if (f.kind === 'refs' || f.kind === 'evidence' || f.key === def.titleKey) continue;
          const txt = normalize(flatten(r.data[f.key]).join(' '));
          if (!txt) continue;
          if ((' ' + txt + ' ').includes(' ' + term + ' ')) { s += f.key.toLowerCase().includes('name') || f.key === 'scientificName' || f.key === 'botanicalName' || f.key === 'localNames' ? 15 : 5; matched.add(f.label); }
          else if (txt.includes(term)) { s += 2; matched.add(f.label); }
        }
      } else matched.add('Title');
      if (s === 0) { all = false; break; }
      score += s;
    }
    if (all && score > 0) hits.push({ record: r, score, matched: [...matched] });
  }
  return hits.sort((a, b) => b.score - a.score);
}

/** Records the administrator linked to `r`, grouped by type, plus backlinks (e.g. diseases that cite magnesium). */
export function relationshipGroups(repo: Repo, r: RecordBase, publishedOnly = true): { type: ContentType; label: string; records: RecordBase[] }[] {
  const seen = new Set<string>();
  const all = [...repo.forwardLinks(r), ...repo.backlinks(r.id)].filter(x => {
    if (seen.has(x.id) || (publishedOnly && x.status !== 'published')) return false;
    seen.add(x.id); return x.type !== 'reference' && x.type !== 'quiz';
  });
  const groups = new Map<ContentType, RecordBase[]>();
  for (const x of all) groups.set(x.type, [...(groups.get(x.type) ?? []), x]);
  return [...groups.entries()].map(([type, records]) => ({ type, label: TYPE_DEFS[type].plural, records }));
}
