import { jsPDF } from 'jspdf';
import { Document, Packer, Paragraph, HeadingLevel, TextRun, Footer, PageNumber, AlignmentType, PageBreak } from 'docx';
import { Repo } from './repo';
import { EVIDENCE_CLASSES, FieldDef, Lang, RecordBase, TYPE_DEFS, listItems, pickLang, recordTitle } from './schema';

export type ExportFormat = 'pdf' | 'docx' | 'html' | 'csv' | 'json';
export interface DocOptions {
  lang: Lang | 'both'; detail: 'detailed' | 'summary'; cover: boolean; toc: boolean; references: boolean; pageNumbers: boolean;
  header: string; footer: string; fontSize: number; pageSize: 'a4' | 'letter' | 'a5'; orientation: 'portrait' | 'landscape';
  title: string; brand: string; disclaimer: Record<Lang, string>; includeDrafts: boolean;
}
export function defaultDocOptions(repo: Repo): DocOptions {
  const p = repo.settings.pdf;
  return { lang: repo.settings.language as Lang, detail: 'detailed', cover: p.cover, toc: p.toc, references: true, pageNumbers: p.pageNumbers, header: p.header, footer: p.footer, fontSize: p.fontSize, pageSize: p.pageSize as any, orientation: p.orientation as any, title: 'Health Reference', brand: repo.settings.brand.name, disclaimer: repo.settings.disclaimer, includeDrafts: true };
}

export interface Block { label: string; lang?: Lang; missLang?: Lang; paras?: string[]; items?: string[]; safety?: boolean; missing?: boolean }
export interface Entry { id: string; type: string; typeLabel: string; title: string; blocks: Block[]; citations: string[]; status: string }

const SUMMARY_SECTIONS = new Set(['Identity', 'Overview', 'Question']);

function langs(o: DocOptions): Lang[] { return o.lang === 'both' ? ['en', 'sw'] : [o.lang]; }

function renderField(repo: Repo, r: RecordBase, f: FieldDef, o: DocOptions): Block[] {
  const v = r.data[f.key];
  const out: Block[] = [];
  if (f.kind.startsWith('bi-')) {
    const filledAny = (['en', 'sw'] as Lang[]).some(l => !pickLang(v, l).missing);
    if (!filledAny) return out;                      // field not filled in at all: omit silently
    for (const lg of langs(o)) {
      const p = pickLang(v, lg);
      if (p.missing) { out.push({ label: f.label, lang: o.lang === 'both' ? lg : undefined, missLang: lg, missing: true, safety: f.safety }); continue; }
      if (f.kind === 'bi-list') out.push({ label: f.label, lang: o.lang === 'both' ? lg : undefined, items: listItems(p.text), safety: f.safety });
      else out.push({ label: f.label, lang: o.lang === 'both' ? lg : undefined, paras: p.text.split(/\n{2,}/).map(x => x.replace(/\n/g, ' ').trim()).filter(Boolean), safety: f.safety });
    }
    return out;
  }
  if (f.kind === 'refs') {
    if (f.refTypes?.includes('reference') && f.refTypes.length === 1) return out;      // handled as citations
    const names = (Array.isArray(v) ? v : []).map((id: string) => repo.get(id)).filter(Boolean).map(x => recordTitle(x!, langs(o)[0]).text || recordTitle(x!, 'en').text || recordTitle(x!, 'sw').text);
    if (names.length) out.push({ label: f.label, items: names });
    return out;
  }
  if (f.kind === 'evidence') { if (v && EVIDENCE_CLASSES[v]) out.push({ label: f.label, paras: [EVIDENCE_CLASSES[v].label] }); return out; }
  if (f.kind === 'bool') { if (v) out.push({ label: f.label, paras: ['Yes'] }); return out; }
  if (v === undefined || v === null || v === '') return out;
  out.push({ label: f.label, paras: [String(v)] });
  return out;
}

export function citationLine(ref: RecordBase): string {
  const d = ref.data;
  const parts = [d.authors, d.title, d.source, d.published, d.doi ? `doi:${d.doi}` : '', d.url].filter(Boolean);
  const cls = d.evidence ? ` [Evidence ${d.evidence}]` : '';
  const flags = (d.outdated ? ' [OUTDATED]' : '') + (!d.verified ? ' [not yet verified]' : '');
  return parts.join('. ') + cls + flags;
}

/** Pure transformation records → document model. Used by every renderer so all formats agree. */
export function buildEntries(repo: Repo, ids: string[], o: DocOptions): Entry[] {
  const entries: Entry[] = [];
  for (const id of ids) {
    const r = repo.get(id);
    if (!r || (!o.includeDrafts && r.status !== 'published')) continue;
    const def = TYPE_DEFS[r.type];
    const blocks: Block[] = [];
    for (const f of repo.fields(r.type)) {
      if (f.key === def.titleKey) continue;
      if (o.detail === 'summary' && !SUMMARY_SECTIONS.has(f.section ?? '') && !f.safety) continue;
      blocks.push(...renderField(repo, r, f, o));
    }
    const titleLang = langs(o);
    const title = titleLang.map(l => recordTitle(r, l).text).filter(Boolean).join(' / ') || recordTitle(r, 'en').fallback || def.label;
    if (r.data.emergency && true) blocks.unshift({ label: 'Medical emergency warning', safety: true, paras: [pickLang(r.data.emergencyWarning, langs(o)[0]).text || 'This condition can be a medical emergency. Seek immediate medical care.'] });
    const citations: string[] = [];
    if (o.references) {
      const refIds = new Set<string>();
      for (const f of repo.fields(r.type)) if (f.kind === 'refs' && f.refTypes?.includes('reference')) (r.data[f.key] ?? []).forEach((x: string) => refIds.add(x));
      for (const rid of refIds) { const ref = repo.get(rid); if (ref) citations.push(citationLine(ref)); }
    }
    entries.push({ id, type: r.type, typeLabel: def.label, title, blocks, citations, status: r.status });
  }
  return entries;
}

const missingText = (b: Block) => `[Not available in ${b.missLang === 'sw' ? 'Kiswahili' : 'English'}]`;
const label = (b: Block) => b.label + (b.lang ? ` (${b.lang === 'sw' ? 'Kiswahili' : 'English'})` : '');

// ----------------------------- JSON / CSV -----------------------------
export function exportJSON(repo: Repo, ids: string[]): string {
  return JSON.stringify(ids.map(i => repo.get(i)).filter(Boolean), null, 2);
}

function csvCell(s: any) { const t = String(s ?? ''); return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }
export function exportCSV(repo: Repo, ids: string[]): string {
  const recs = ids.map(i => repo.get(i)).filter(Boolean) as RecordBase[];
  const cols: string[] = []; const colSet = new Set<string>();
  const rows = recs.map(r => {
    const row: Record<string, string> = { id: r.id, type: r.type, status: r.status, review: r.review, updated_at: r.updatedAt, categories: r.categoryIds.join('|') };
    for (const f of repo.fields(r.type)) {
      const v = r.data[f.key];
      if (f.kind.startsWith('bi-')) { row[`${f.key}_en`] = v?.en ?? ''; row[`${f.key}_sw`] = v?.sw ?? ''; }
      else row[f.key] = Array.isArray(v) ? v.join('|') : v ?? '';
    }
    for (const k of Object.keys(row)) if (!colSet.has(k)) { colSet.add(k); cols.push(k); }
    return row;
  });
  return '\uFEFF' + [cols.map(csvCell).join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\r\n');
}

// ----------------------------- HTML -----------------------------
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export function exportHTML(repo: Repo, ids: string[], o: DocOptions): string {
  const entries = buildEntries(repo, ids, o);
  const L = langs(o)[0];
  const body = entries.map(e => `<section id="e-${e.id}"><p class="kind">${esc(e.typeLabel)}${e.status !== 'published' ? ` · <em>${esc(e.status)}</em>` : ''}</p><h2>${esc(e.title)}</h2>` +
    e.blocks.map(b => `<div class="blk${b.safety ? ' safety' : ''}"><h3>${esc(label(b))}</h3>${b.missing ? `<p class="miss">${esc(missingText(b))}</p>` : (b.paras ?? []).map(p => `<p>${esc(p)}</p>`).join('') + (b.items ? `<ul>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '')}</div>`).join('') +
    (e.citations.length ? `<div class="blk"><h3>References</h3><ol>${e.citations.map(c => `<li>${esc(c)}</li>`).join('')}</ol></div>` : '') + '</section>').join('\n');
  const toc = o.toc ? `<nav><h2>Contents</h2><ol>${entries.map(e => `<li><a href="#e-${e.id}">${esc(e.title)}</a></li>`).join('')}</ol></nav>` : '';
  return `<!doctype html><html lang="${L}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title>
<style>body{font:${o.fontSize + 4}px/1.6 Georgia,serif;max-width:780px;margin:2rem auto;padding:0 1rem;color:#1d2a2c}h1,h2,h3{font-family:system-ui,sans-serif}h1{color:#0f5c63}h2{border-bottom:2px solid #0f5c63;padding-bottom:.2em;margin-top:2.2em}h3{font-size:.8em;text-transform:uppercase;letter-spacing:.06em;color:#4a6064;margin:1.2em 0 .2em}.kind{color:#c46a2d;font:600 .75em system-ui;text-transform:uppercase;margin:2em 0 0}.safety{background:#fdf0ea;border-left:4px solid #b3261e;padding:.1em 1em}.miss{color:#8a8a8a;font-style:italic}footer{margin-top:3em;font-size:.8em;color:#5b6b6e}</style></head>
<body><h1>${esc(o.title)}</h1><p>${esc(o.brand)} · ${new Date().toISOString().slice(0, 10)}</p>${toc}${body}<footer>${esc(o.disclaimer[L])}</footer></body></html>`;
}

// ----------------------------- DOCX -----------------------------
export async function exportDOCX(repo: Repo, ids: string[], o: DocOptions): Promise<Uint8Array> {
  const entries = buildEntries(repo, ids, o);
  const L = langs(o)[0];
  const sz = o.fontSize * 2;
  const kids: Paragraph[] = [];
  if (o.cover) {
    kids.push(new Paragraph({ spacing: { before: 3000 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: o.brand, size: 28, color: '0F5C63' })] }));
    kids.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 600 }, heading: HeadingLevel.TITLE, children: [new TextRun({ text: o.title })] }));
    kids.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: new Date().toISOString().slice(0, 10), size: 22 })] }));
    kids.push(new Paragraph({ spacing: { before: 2400 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: o.disclaimer[L], italics: true, size: 18 })] }));
    kids.push(new Paragraph({ children: [new PageBreak()] }));
  }
  if (o.toc) {
    kids.push(new Paragraph({ heading: HeadingLevel.HEADING_1, text: 'Contents' }));
    entries.forEach((e, i) => kids.push(new Paragraph({ text: `${i + 1}. ${e.title}` })));
    kids.push(new Paragraph({ children: [new PageBreak()] }));
  }
  for (const e of entries) {
    kids.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: false, children: [new TextRun({ text: e.title })] }));
    kids.push(new Paragraph({ children: [new TextRun({ text: e.typeLabel + (e.status !== 'published' ? ` · ${e.status}` : ''), color: 'C46A2D', size: 18 })] }));
    for (const b of e.blocks) {
      kids.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: label(b), color: b.safety ? 'B3261E' : '2F4A4E' })] }));
      if (b.missing) kids.push(new Paragraph({ children: [new TextRun({ text: missingText(b), italics: true, color: '888888', size: sz })] }));
      for (const p of b.paras ?? []) kids.push(new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: p, size: sz })] }));
      for (const it of b.items ?? []) kids.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: it, size: sz })] }));
    }
    if (e.citations.length) {
      kids.push(new Paragraph({ heading: HeadingLevel.HEADING_3, text: 'References' }));
      e.citations.forEach((c, i) => kids.push(new Paragraph({ children: [new TextRun({ text: `[${i + 1}] ${c}`, size: sz - 2 })] })));
    }
  }
  const pageNum = o.pageNumbers ? new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: o.footer ? o.footer + '  ·  ' : '' }), new TextRun({ children: [PageNumber.CURRENT] })] })] }) : undefined;
  const doc = new Document({ title: o.title, creator: o.brand, sections: [{ properties: { page: { size: { orientation: o.orientation === 'landscape' ? 'landscape' as any : 'portrait' as any } } }, footers: pageNum ? { default: pageNum } : undefined, children: kids }] });
  return new Uint8Array(await Packer.toBuffer(doc).catch(async () => new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer())) as any);
}

// ----------------------------- PDF -----------------------------
const WINANSI_MAP: Record<string, string> = { '≥': '>=', '≤': '<=', '→': '->', '←': '<-', '₂': '2', '₃': '3', '₁': '1', '‑': '-', '−': '-', '×': 'x', '≈': '~', 'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'μ': 'u', 'Δ': 'delta' };
export function pdfSafe(s: string): string {
  return s.replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\n]/g, ch => WINANSI_MAP[ch] ?? '?');
}

export async function exportPDF(repo: Repo, ids: string[], o: DocOptions, onProgress?: (done: number, total: number) => void): Promise<Uint8Array> {
  const entries = buildEntries(repo, ids, o);
  const doc = new jsPDF({ unit: 'mm', format: o.pageSize, orientation: o.orientation });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const M = 18, textW = W - 2 * M, base = o.fontSize, lh = base * 0.42;
  const L = langs(o)[0];
  const teal: [number, number, number] = [15, 92, 99];
  const tocEntriesPerPage = Math.floor((H - 2 * M - 14) / 6.5);
  const tocPages = o.toc ? Math.max(1, Math.ceil(entries.length / tocEntriesPerPage)) : 0;
  let y = M;

  if (o.cover) {
    doc.setFillColor(...teal); doc.rect(0, 0, W, H * 0.42, 'F');
    doc.setTextColor(247, 244, 238); doc.setFont('helvetica', 'normal'); doc.setFontSize(14); doc.text(pdfSafe(o.brand), M, 40);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(30); doc.text(doc.splitTextToSize(pdfSafe(o.title), textW), M, 70);
    doc.setTextColor(60, 70, 72); doc.setFont('helvetica', 'normal'); doc.setFontSize(11);
    doc.text(`${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} · ${o.lang === 'both' ? 'English + Kiswahili' : o.lang === 'sw' ? 'Kiswahili' : 'English'} · ${new Date().toISOString().slice(0, 10)}`, M, H * 0.42 + 16);
    doc.setFontSize(9); doc.setTextColor(110, 110, 110);
    doc.text(doc.splitTextToSize(pdfSafe(o.disclaimer[L]), textW), M, H - 40);
    doc.addPage();
  }
  const tocStartPage = doc.getNumberOfPages();
  for (let i = 1; i < tocPages; i++) doc.addPage();
  if (o.toc && tocPages) doc.addPage();      // first body page
  y = M;
  const pageOf: number[] = [];
  const ensure = (h: number) => { if (y + h > H - M - 6) { doc.addPage(); y = M; } };

  for (const [idx, e] of entries.entries()) {
    if (idx > 0 || y > M) { doc.addPage(); y = M; }
    pageOf.push(doc.getNumberOfPages());
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(196, 106, 45); doc.text(pdfSafe(e.typeLabel.toUpperCase() + (e.status !== 'published' ? ' · ' + e.status.toUpperCase() : '')), M, y); y += 5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(base + 9); doc.setTextColor(...teal);
    const tl = doc.splitTextToSize(pdfSafe(e.title), textW); doc.text(tl, M, y + 5); y += tl.length * (base + 9) * 0.42 + 4;
    doc.setDrawColor(...teal); doc.setLineWidth(0.5); doc.line(M, y, W - M, y); y += 5;
    for (const b of e.blocks) {
      ensure(14);
      const col: [number, number, number] = b.safety ? [179, 38, 30] : [74, 96, 100];
      doc.setFont('helvetica', 'bold'); doc.setFontSize(base - 2); doc.setTextColor(...col);
      doc.text(pdfSafe(label(b).toUpperCase()), M + (b.safety ? 3 : 0), y); y += 4.5;
      const startY = y;
      doc.setFont('helvetica', b.missing ? 'italic' : 'normal'); doc.setFontSize(base); doc.setTextColor(b.missing ? 130 : 30, b.missing ? 130 : 42, b.missing ? 130 : 44);
      const lines: string[] = b.missing ? [missingText(b)] : [];
      for (const p of b.paras ?? []) lines.push(...doc.splitTextToSize(pdfSafe(p), textW - 4), '');
      for (const it of b.items ?? []) { const w = doc.splitTextToSize(pdfSafe(it), textW - 9); lines.push('• ' + w[0], ...w.slice(1).map((x: string) => '   ' + x)); }
      for (const ln of lines) {
        if (y + lh > H - M - 6) { doc.addPage(); y = M; }
        if (ln === '') { y += lh * 0.5; continue; }
        doc.text(ln, M + (b.safety ? 3 : 0), y); y += lh;
      }
      if (b.safety) { doc.setDrawColor(179, 38, 30); doc.setLineWidth(0.8); doc.line(M, startY - 5, M, y - lh + 1); }
      y += 3;
    }
    if (e.citations.length) {
      ensure(14);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(base - 2); doc.setTextColor(74, 96, 100); doc.text('REFERENCES', M, y); y += 4.5;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(base - 2); doc.setTextColor(60, 70, 72);
      e.citations.forEach((c, i) => { for (const ln of doc.splitTextToSize(pdfSafe(`[${i + 1}] ${c}`), textW)) { if (y + lh > H - M - 6) { doc.addPage(); y = M; } doc.text(ln, M, y); y += lh * 0.9; } });
    }
    onProgress?.(idx + 1, entries.length);
    if (idx % 25 === 24) await new Promise(r => setTimeout(r, 0));   // keep the UI responsive for large exports
  }

  if (o.toc && tocPages) {
    let page = tocStartPage, k = 0;
    for (let p = 0; p < tocPages; p++) {
      doc.setPage(page + p); let ty = M;
      if (p === 0) { doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...teal); doc.text('Contents', M, ty + 4); ty += 14; }
      for (let i = 0; i < tocEntriesPerPage && k < entries.length; i++, k++) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(base); doc.setTextColor(30, 42, 44);
        const t = pdfSafe(entries[k].title); const clipped = doc.splitTextToSize(t, textW - 16)[0];
        doc.text(clipped, M, ty); doc.text(String(pageOf[k] - (o.cover ? 1 : 0)), W - M, ty, { align: 'right' });
        doc.link(M, ty - 4, textW, 6, { pageNumber: pageOf[k] }); ty += 6.5;
      }
    }
  }
  const total = doc.getNumberOfPages(), first = o.cover ? 2 : 1;
  for (let p = first; p <= total; p++) {
    doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(130, 140, 142);
    if (o.header) doc.text(pdfSafe(o.header), M, 10);
    doc.text(pdfSafe(o.footer || o.brand), M, H - 8);
    if (o.pageNumbers) doc.text(`${p - first + 1}`, W - M, H - 8, { align: 'right' });
  }
  return new Uint8Array(doc.output('arraybuffer'));
}

export async function exportAs(format: ExportFormat, repo: Repo, ids: string[], o: DocOptions, onProgress?: (d: number, t: number) => void): Promise<{ bytes: Uint8Array | string; mime: string; ext: string }> {
  switch (format) {
    case 'json': return { bytes: exportJSON(repo, ids), mime: 'application/json', ext: 'json' };
    case 'csv': return { bytes: exportCSV(repo, ids), mime: 'text/csv', ext: 'csv' };
    case 'html': return { bytes: exportHTML(repo, ids, o), mime: 'text/html', ext: 'html' };
    case 'docx': return { bytes: await exportDOCX(repo, ids, o), mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' };
    case 'pdf': return { bytes: await exportPDF(repo, ids, o, onProgress), mime: 'application/pdf', ext: 'pdf' };
  }
}
