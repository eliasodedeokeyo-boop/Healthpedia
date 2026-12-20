import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { Repo } from './repo';
import { ContentType, EVIDENCE_CLASSES, Lang, RecordBase, TYPE_DEFS, listItems, pickLang, recordTitle } from './schema';
import { citationLine } from './exporters';

// Social media studio. Slides are generated ONLY from fields the administrator has entered in the database;
// a slide whose source field is empty is skipped rather than filled with invented text.

export interface Slide { kicker: string; title: string; body: string; items: string[]; kind: 'cover' | 'content' | 'safety' | 'refs'; image?: string }
export interface Brand { name: string; primary: string; accent: string; bg: string; ink: string; font: string; logo?: CanvasImageSource | null; tagline?: string }
export interface Format { id: string; label: string; w: number; h: number }
export const FORMATS: Format[] = [
  { id: 'ig-post', label: 'Instagram post 1080×1080', w: 1080, h: 1080 },
  { id: 'ig-carousel', label: 'Instagram carousel 1080×1350', w: 1080, h: 1350 },
  { id: 'ig-story', label: 'Instagram story 1080×1920', w: 1080, h: 1920 },
  { id: 'tiktok', label: 'TikTok vertical 1080×1920', w: 1080, h: 1920 },
  { id: 'fb-post', label: 'Facebook post 1200×630', w: 1200, h: 630 },
  { id: 'poster', label: 'Educational poster 1800×2400', w: 1800, h: 2400 }
];

export interface TemplateDef { id: string; label: string; types: ContentType[]; free?: boolean; accent?: string }
export const TEMPLATES: TemplateDef[] = [
  { id: 'disease', label: 'Disease education', types: ['disease'], accent: '#a23b3b' },
  { id: 'anatomy', label: 'Anatomy education', types: ['anatomy', 'organ'], accent: '#3b5ea2' },
  { id: 'vitamin', label: 'Vitamin information', types: ['vitamin'], accent: '#c46a2d' },
  { id: 'mineral', label: 'Mineral information', types: ['mineral'], accent: '#5b6b8a' },
  { id: 'herb', label: 'Herbal education', types: ['herb'], accent: '#3f7d3a' },
  { id: 'nutrition', label: 'Nutritional information', types: ['food', 'vitamin', 'mineral'], accent: '#8a6d1f' },
  { id: 'food', label: 'Food benefits', types: ['food'], accent: '#b0482a' },
  { id: 'biochem', label: 'Biochemistry explanation', types: ['biochemistry', 'physiology'], accent: '#6a3d9a' },
  { id: 'fact', label: 'Medical fact', types: [], free: true, accent: '#0f5c63' },
  { id: 'myth', label: 'Myth versus evidence', types: [], free: true, accent: '#b3261e' }
];

interface Part { title: string; keys: string[]; safety?: boolean }
const PLAN: Record<string, Part[]> = {
  vitamin: [{ title: 'Functions', keys: ['functions'] }, { title: 'Food sources', keys: ['foodSources'] }, { title: 'Deficiency', keys: ['deficiencySymptoms', 'deficiencyCauses'] }, { title: 'In human physiology', keys: ['absorption', 'metabolism', 'pathways'] }, { title: 'Safety and supplementation', keys: ['toxicity', 'supplementSafety', 'interactions'], safety: true }],
  mineral: [{ title: 'What is it?', keys: ['summary'] }, { title: 'Functions', keys: ['functions'] }, { title: 'Food sources', keys: ['foodSources'] }, { title: 'Deficiency', keys: ['deficiency', 'deficiencySymptoms'] }, { title: 'In human physiology', keys: ['absorption', 'metabolism'] }, { title: 'Safety and supplementation', keys: ['toxicity', 'supplementation', 'interactions'], safety: true }],
  disease: [{ title: 'What is it?', keys: ['definition', 'introduction'] }, { title: 'Causes', keys: ['causes'] }, { title: 'Risk factors', keys: ['riskFactors'] }, { title: 'Symptoms', keys: ['symptoms', 'earlySigns'] }, { title: 'Diagnosis', keys: ['diagnosis', 'labTests'] }, { title: 'Prevention', keys: ['prevention'] }, { title: 'When to seek care', keys: ['whenToSeekCare', 'emergencyWarning'], safety: true }],
  herb: [{ title: 'Traditional use', keys: ['traditionalUses'] }, { title: 'Parts used', keys: ['partsUsed'] }, { title: 'What the research says', keys: ['scientificEvidence'] }, { title: 'Safety and interactions', keys: ['safety', 'drugInteractions', 'contraindications', 'pregnancy'], safety: true }],
  food: [{ title: 'About', keys: ['description'] }, { title: 'Potential benefits', keys: ['benefits'] }, { title: 'Nutrients', keys: ['vitaminsText', 'mineralsText', 'compounds'] }, { title: 'Considerations', keys: ['risks', 'allergies'], safety: true }, { title: 'Preparation', keys: ['preparation', 'cookingEffects'] }],
  nutrition: [{ title: 'Overview', keys: ['description', 'summary', 'functions'] }, { title: 'Sources', keys: ['foodSources', 'benefits'] }, { title: 'Safety', keys: ['toxicity', 'risks', 'allergies'], safety: true }],
  anatomy: [{ title: 'Description', keys: ['description'] }, { title: 'Location', keys: ['location'] }, { title: 'Functions', keys: ['functions'] }, { title: 'When disease strikes', keys: ['pathologyNote'] }],
  biochem: [{ title: 'Summary', keys: ['summary'] }, { title: 'How it works', keys: ['pathway', 'mechanism', 'regulation'] }, { title: 'Relevance to health', keys: ['healthRelevance', 'clinicalRelevance'] }]
};

const sentences = (s: string) => s.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g)?.map(x => x.trim()).filter(Boolean) ?? [s];

/** Split long text into slide-sized pieces on sentence boundaries. */
export function splitText(text: string, max = 340): string[] {
  const out: string[] = []; let cur = '';
  for (const s of sentences(text.replace(/\s+/g, ' ').trim())) {
    if ((cur + ' ' + s).trim().length > max && cur) { out.push(cur.trim()); cur = s; } else cur = (cur + ' ' + s).trim();
  }
  if (cur) out.push(cur);
  return out;
}

export function makeSlides(repo: Repo, recordId: string, templateId: string, lang: Lang, opts: { maxSlides?: number; refs?: boolean } = {}): Slide[] {
  const r = repo.get(recordId);
  const tpl = TEMPLATES.find(t => t.id === templateId);
  if (!r || !tpl || tpl.free) return [];
  const plan = PLAN[templateId] ?? PLAN[r.type] ?? [];
  const name = recordTitle(r, lang).text || recordTitle(r, lang === 'en' ? 'sw' : 'en').text;
  const slides: Slide[] = [{ kicker: TYPE_DEFS[r.type].label, title: name, body: '', items: [], kind: 'cover' }];
  const typeLabel = TYPE_DEFS[r.type].label;
  for (const part of plan) {
    let body = '', items: string[] = [];
    for (const k of part.keys) {
      const f = repo.fields(r.type).find(x => x.key === k);
      if (!f) continue;
      const v = pickLang(r.data[k], lang);
      if (v.missing) continue;
      if (f.kind === 'bi-list') items.push(...listItems(v.text)); else body += (body ? ' ' : '') + v.text.replace(/\s+/g, ' ');
    }
    if (!body && !items.length) continue;                                   // never invent: skip empty slides
    const pieces = body ? splitText(body) : [''];
    const chunks: string[][] = []; for (let i = 0; i < items.length; i += 6) chunks.push(items.slice(i, i + 6));
    const n = Math.max(pieces.length, chunks.length, 1);
    for (let i = 0; i < n; i++) slides.push({ kicker: name, title: n > 1 ? `${part.title} (${i + 1}/${n})` : part.title, body: pieces[i] ?? '', items: chunks[i] ?? [], kind: part.safety ? 'safety' : 'content' });
  }
  void typeLabel;
  const cites: string[] = [];
  if (opts.refs !== false) for (const f of repo.fields(r.type)) if (f.kind === 'refs' && f.refTypes?.includes('reference')) for (const id of r.data[f.key] ?? []) { const ref = repo.get(id); if (ref) cites.push(shortCite(ref)); }
  const max = opts.maxSlides ?? 10;
  let content = slides.slice(0, max - 1);
  content.push({ kicker: name, title: lang === 'sw' ? 'Marejeo' : 'Scientific references', body: cites.length ? '' : (lang === 'sw' ? 'Hakuna marejeo yaliyoambatishwa bado.' : 'No references attached yet.'), items: cites.slice(0, 6), kind: 'refs' });
  return content;
}

function shortCite(ref: RecordBase): string {
  const d = ref.data; const cls = d.evidence ? ` · Evidence ${d.evidence}` : '';
  return `${d.source || d.authors || ''}${d.source || d.authors ? ' – ' : ''}${d.title || citationLine(ref)}${cls}`.slice(0, 160);
}

/** Free-form decks (medical fact, myth vs evidence): content comes entirely from the administrator. */
export function blankDeck(templateId: string, lang: Lang): Slide[] {
  if (templateId === 'myth') return [
    { kicker: lang === 'sw' ? 'Dhana potofu au ukweli?' : 'Myth or evidence?', title: '', body: '', items: [], kind: 'cover' },
    { kicker: lang === 'sw' ? 'Dhana' : 'The claim', title: lang === 'sw' ? 'Dhana' : 'Myth', body: '', items: [], kind: 'safety' },
    { kicker: lang === 'sw' ? 'Utafiti' : 'The research', title: lang === 'sw' ? 'Ushahidi unasema nini' : 'What the evidence says', body: '', items: [], kind: 'content' },
    { kicker: '', title: lang === 'sw' ? 'Hitimisho' : 'Verdict', body: '', items: [], kind: 'content' },
    { kicker: '', title: lang === 'sw' ? 'Marejeo' : 'References', body: '', items: [], kind: 'refs' }
  ];
  return [
    { kicker: lang === 'sw' ? 'Ukweli wa kitabibu' : 'Medical fact', title: '', body: '', items: [], kind: 'cover' },
    { kicker: '', title: lang === 'sw' ? 'Maelezo' : 'Explained', body: '', items: [], kind: 'content' },
    { kicker: '', title: lang === 'sw' ? 'Marejeo' : 'References', body: '', items: [], kind: 'refs' }
  ];
}

export const verdictText = (cls: string, lang: Lang) => EVIDENCE_CLASSES[cls]?.label ?? (lang === 'sw' ? 'Haijabainishwa' : 'Not classified');

// ------------------------------------ rendering ------------------------------------
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/)) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    }
    lines.push(line);
  }
  return lines;
}

/** Draws one slide. Text is auto-fitted (shrinks, then ellipsizes) so nothing ever overflows the canvas. */
export function renderSlide(canvas: HTMLCanvasElement | OffscreenCanvas, s: Slide, brand: Brand, fmt: Format, index: number, total: number, disclaimer: string, accent?: string) {
  canvas.width = fmt.w; canvas.height = fmt.h;
  const ctx = (canvas as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D;
  const W = fmt.w, H = fmt.h, u = Math.min(W, H) / 1080, pad = 80 * u;
  const tall = H > W * 1.2, wide = W > H * 1.5;
  const ac = accent ?? brand.primary;
  ctx.fillStyle = brand.bg; ctx.fillRect(0, 0, W, H);
  if (s.kind === 'cover') {
    ctx.fillStyle = ac; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.beginPath(); ctx.arc(W * 0.9, H * 0.15, 380 * u, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(W * 0.1, H * 0.95, 300 * u, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = ac; ctx.fillRect(0, 0, W, 18 * u);
    if (s.kind === 'safety') { ctx.fillStyle = '#fbeee9'; ctx.fillRect(0, 18 * u, W, H); }
  }
  const dark = s.kind === 'cover';
  const ink = dark ? '#ffffff' : brand.ink;
  // brand row
  ctx.textBaseline = 'alphabetic';
  let bx = pad;
  if (brand.logo) { try { ctx.drawImage(brand.logo, bx, pad - 20 * u, 56 * u, 56 * u); bx += 70 * u; } catch { /* ignore broken logo */ } }
  ctx.fillStyle = dark ? 'rgba(255,255,255,.9)' : ac; ctx.font = `700 ${28 * u}px ${brand.font}`; ctx.fillText(brand.name.toUpperCase(), bx, pad + 12 * u);
  let y = pad + (tall ? 170 : wide ? 90 : 130) * u;
  const innerW = W - 2 * pad;
  if (s.kicker) { ctx.fillStyle = dark ? 'rgba(255,255,255,.8)' : brand.accent; ctx.font = `600 ${30 * u}px ${brand.font}`; const kl = wrap(ctx, s.kicker.toUpperCase(), innerW).slice(0, 2); kl.forEach((l, i) => ctx.fillText(l, pad, y + i * 38 * u)); y += kl.length * 38 * u + 24 * u; }
  // title
  const tSize = (s.kind === 'cover' ? (wide ? 84 : 104) : (wide ? 56 : 72)) * u;
  ctx.fillStyle = ink; ctx.font = `700 ${tSize}px ${brand.font}`;
  const tl = wrap(ctx, s.title || ' ', innerW).slice(0, 4); tl.forEach((l, i) => ctx.fillText(l, pad, y + tSize + i * tSize * 1.12)); y += tl.length * tSize * 1.12 + 40 * u;
  if (s.kind !== 'cover') { ctx.fillStyle = s.kind === 'safety' ? '#b3261e' : brand.accent; ctx.fillRect(pad, y - 20 * u, 120 * u, 8 * u); y += 36 * u; }
  // body fit
  const footerH = 150 * u, avail = H - y - footerH;
  const content = [s.body, ...s.items.map(i => '• ' + i)].filter(Boolean).join('\n\n');
  let size = (wide ? 34 : 44) * u, lines: string[] = [], lh = 0;
  for (; size >= 22 * u; size -= 2 * u) { ctx.font = `400 ${size}px ${brand.font}`; lines = wrap(ctx, content, innerW); lh = size * 1.38; if (lines.length * lh <= avail) break; }
  const maxLines = Math.max(1, Math.floor(avail / lh));
  if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
  ctx.fillStyle = dark ? 'rgba(255,255,255,.92)' : brand.ink; ctx.font = `400 ${size}px ${brand.font}`;
  lines.forEach((l, i) => { if (l) ctx.fillText(l, pad, y + size + i * lh); });
  // footer: disclaimer + page
  ctx.fillStyle = dark ? 'rgba(255,255,255,.75)' : '#6b7a7c'; ctx.font = `400 ${20 * u}px ${brand.font}`;
  wrap(ctx, disclaimer, innerW - 120 * u).slice(0, 3).forEach((l, i) => ctx.fillText(l, pad, H - pad + 10 * u - (2 - i) * 26 * u));
  if (total > 1) { ctx.textAlign = 'right'; ctx.font = `700 ${26 * u}px ${brand.font}`; ctx.fillText(`${index + 1}/${total}`, W - pad, H - pad + 10 * u); ctx.textAlign = 'left'; }
}

export function slideToBlob(s: Slide, brand: Brand, fmt: Format, i: number, n: number, disclaimer: string, type: 'image/png' | 'image/jpeg', accent?: string): Promise<Blob> {
  const c = document.createElement('canvas');
  renderSlide(c, s, brand, fmt, i, n, disclaimer, accent);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Image export failed')), type, 0.92));
}

export async function exportSlides(slides: Slide[], brand: Brand, fmt: Format, disclaimer: string, kind: 'png' | 'jpg' | 'pdf' | 'zip', accent?: string): Promise<{ blob: Blob; ext: string }> {
  const mime = kind === 'jpg' ? 'image/jpeg' : 'image/png';
  if (kind === 'pdf') {
    const pdf = new jsPDF({ unit: 'px', format: [fmt.w, fmt.h], orientation: fmt.w > fmt.h ? 'landscape' : 'portrait', hotfixes: ['px_scaling'] });
    for (let i = 0; i < slides.length; i++) {
      const c = document.createElement('canvas'); renderSlide(c, slides[i], brand, fmt, i, slides.length, disclaimer, accent);
      if (i > 0) pdf.addPage([fmt.w, fmt.h], fmt.w > fmt.h ? 'landscape' : 'portrait');
      pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, fmt.w, fmt.h);
    }
    return { blob: pdf.output('blob'), ext: 'pdf' };
  }
  if (kind === 'zip' || slides.length > 1) {
    const zip = new JSZip();
    for (let i = 0; i < slides.length; i++) zip.file(`slide-${String(i + 1).padStart(2, '0')}.${kind === 'jpg' ? 'jpg' : 'png'}`, await slideToBlob(slides[i], brand, fmt, i, slides.length, disclaimer, mime as any, accent));
    return { blob: await zip.generateAsync({ type: 'blob' }), ext: 'zip' };
  }
  return { blob: await slideToBlob(slides[0], brand, fmt, 0, 1, disclaimer, mime as any, accent), ext: kind === 'jpg' ? 'jpg' : 'png' };
}
