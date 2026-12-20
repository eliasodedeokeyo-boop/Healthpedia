// Content model. Every content type is described declaratively; the admin editor,
// exporters, search index, Google Sheets tabs and social studio are all driven by it,
// so an administrator can add fields at runtime without touching source code.

export type Lang = 'en' | 'sw';
export const LANGS: Lang[] = ['en', 'sw'];
export const LANG_NAMES: Record<Lang, string> = { en: 'English', sw: 'Kiswahili' };

export type Bi = { en?: string; sw?: string };

export type ContentType =
  | 'disease' | 'anatomy' | 'organ' | 'physiology' | 'biochemistry'
  | 'food' | 'herb' | 'vitamin' | 'mineral' | 'supplement' | 'medicine'
  | 'chapter' | 'quiz' | 'reference' | 'media' | 'category';

export type FieldKind =
  | 'bi-text'      // short text, independent EN/SW values
  | 'bi-long'      // long text (markdown-lite), independent EN/SW values
  | 'bi-list'      // one item per line, independent EN/SW values
  | 'text' | 'number' | 'select' | 'bool'
  | 'refs'         // links to other records (ids)
  | 'evidence';    // evidence class A-E

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  options?: string[];          // for select
  refTypes?: ContentType[];    // for refs
  section?: string;            // grouping in editor / reader
  safety?: boolean;            // render with warning styling
  help?: string;
}

export interface TypeDef {
  type: ContentType;
  label: string;
  plural: string;
  /** field holding the display title (bi-text) */
  titleKey: string;
  /** navigation section id this type belongs to */
  nav: string;
  fields: FieldDef[];
}

export const EVIDENCE_CLASSES: Record<string, { label: string; color: string }> = {
  A: { label: 'A · Strong clinical evidence', color: '#1d7a46' },
  B: { label: 'B · Moderate clinical evidence', color: '#4f8a1f' },
  C: { label: 'C · Preliminary research', color: '#b8860b' },
  D: { label: 'D · Traditional use, not clinically confirmed', color: '#b45f06' },
  E: { label: 'E · Unsupported or contradicted claims', color: '#b3261e' }
};

const t = (key: string, label: string, section?: string): FieldDef => ({ key, label, kind: 'bi-text', section });
const l = (key: string, label: string, section?: string, safety = false): FieldDef => ({ key, label, kind: 'bi-long', section, safety });
const li = (key: string, label: string, section?: string, safety = false): FieldDef => ({ key, label, kind: 'bi-list', section, safety });
const tx = (key: string, label: string, section?: string): FieldDef => ({ key, label, kind: 'text', section });
const rf = (key: string, label: string, refTypes: ContentType[], section = 'Relationships'): FieldDef => ({ key, label, kind: 'refs', refTypes, section });
const ev = (key = 'evidence', label = 'Evidence classification'): FieldDef => ({ key, label, kind: 'evidence', section: 'Evidence' });

const common = (): FieldDef[] => [
  rf('references', 'References', ['reference'], 'Evidence'),
  rf('related', 'Related records', ['disease', 'anatomy', 'organ', 'food', 'herb', 'vitamin', 'mineral', 'supplement', 'medicine', 'physiology', 'biochemistry', 'chapter'])
];

export const TYPE_DEFS: Record<ContentType, TypeDef> = {
  disease: {
    type: 'disease', label: 'Disease', plural: 'Diseases', titleKey: 'name', nav: 'diseases',
    fields: [
      t('name', 'Disease name', 'Identity'), tx('scientificName', 'Scientific / medical name', 'Identity'),
      tx('diseaseCategory', 'Disease category', 'Identity'), tx('icd', 'ICD-11 code (optional)', 'Identity'),
      t('systems', 'Affected body system(s)', 'Identity'), t('organs', 'Affected organs', 'Identity'),
      l('definition', 'Definition', 'Overview'), l('introduction', 'Introduction', 'Overview'),
      li('causes', 'Causes', 'Overview'), li('riskFactors', 'Risk factors', 'Overview'),
      l('pathophysiology', 'Disease mechanisms (pathophysiology)', 'Mechanism'),
      li('symptoms', 'Symptoms', 'Clinical picture'), li('earlySigns', 'Early warning signs', 'Clinical picture'),
      li('advancedSymptoms', 'Advanced symptoms', 'Clinical picture'), li('complications', 'Possible complications', 'Clinical picture'),
      li('diagnosis', 'Diagnostic procedures', 'Diagnosis'), li('labTests', 'Relevant laboratory tests', 'Diagnosis'),
      l('medicalTreatment', 'Medical treatment options', 'Management'), l('lifestyle', 'Lifestyle management', 'Management'),
      l('nutrition', 'Nutritional considerations', 'Nutrition & natural health'),
      li('vitaminsMinerals', 'Relevant vitamins and minerals', 'Nutrition & natural health'),
      li('foodsText', 'Relevant foods', 'Nutrition & natural health'),
      l('herbsTraditional', 'Herbs and traditional medicinal uses', 'Nutrition & natural health'),
      l('evidenceSummary', 'Scientific evidence for suggested interventions', 'Evidence'),
      l('risksContra', 'Known risks and contraindications', 'Safety', true),
      l('interactions', 'Drug and herb interactions', 'Safety', true),
      l('notRecommended', 'Interventions not recommended', 'Safety', true),
      l('prevention', 'Prevention', 'Prevention'),
      l('whenToSeekCare', 'When to seek medical attention', 'Safety', true),
      { key: 'emergency', label: 'Can be a medical emergency', kind: 'bool', section: 'Safety' },
      l('emergencyWarning', 'Emergency warning text', 'Safety', true),
      ev(), rf('foods', 'Relevant foods', ['food']), rf('herbs', 'Researched herbs', ['herb']),
      rf('vitamins', 'Relevant vitamins', ['vitamin']), rf('minerals', 'Relevant minerals', ['mineral']),
      rf('anatomyRefs', 'Related anatomy', ['anatomy', 'organ']), ...common()
    ]
  },
  anatomy: {
    type: 'anatomy', label: 'Anatomical structure', plural: 'Anatomy', titleKey: 'name', nav: 'anatomy',
    fields: [
      t('name', 'Name', 'Identity'), tx('scientificName', 'Scientific (Latin) name', 'Identity'),
      tx('layer', 'Anatomy layer (skeleton, muscle, nerve, vessel, organ…)', 'Identity'),
      tx('diagramId', 'Diagram shape id (links to the interactive diagram)', 'Identity'),
      l('description', 'Description', 'Overview'), l('location', 'Location in the body', 'Overview'),
      li('functions', 'Functions', 'Overview'), li('hormonesEnzymes', 'Related hormones, enzymes, biochemical processes', 'Overview'),
      l('pathologyNote', 'How disease affects this structure', 'Pathology'),
      rf('diseases', 'Associated diseases', ['disease']), rf('structures', 'Related organs and structures', ['anatomy', 'organ']),
      tx('animationUrl', 'Educational animation (media id or URL)', 'Media'), ...common()
    ]
  },
  organ: {
    type: 'organ', label: 'Organ', plural: 'Organs', titleKey: 'name', nav: 'anatomy',
    fields: [
      t('name', 'Name', 'Identity'), tx('scientificName', 'Scientific (Latin) name', 'Identity'),
      tx('diagramId', 'Diagram shape id', 'Identity'),
      l('description', 'Description', 'Overview'), l('location', 'Location in the body', 'Overview'),
      li('functions', 'Functions', 'Overview'), li('hormonesEnzymes', 'Related hormones / enzymes', 'Overview'),
      l('pathologyNote', 'How disease affects this organ', 'Pathology'),
      rf('diseases', 'Associated diseases', ['disease']), ...common()
    ]
  },
  physiology: {
    type: 'physiology', label: 'Physiology topic', plural: 'Physiology', titleKey: 'name', nav: 'physiology',
    fields: [t('name', 'Topic', 'Identity'), l('summary', 'Summary', 'Overview'), l('mechanism', 'How it works', 'Overview'),
      l('regulation', 'Regulation', 'Overview'), l('clinicalRelevance', 'Clinical relevance', 'Overview'), ...common()]
  },
  biochemistry: {
    type: 'biochemistry', label: 'Biochemistry topic', plural: 'Biochemistry', titleKey: 'name', nav: 'biochemistry',
    fields: [t('name', 'Topic', 'Identity'), tx('formula', 'Formula / pathway notation', 'Identity'), l('summary', 'Summary', 'Overview'),
      l('pathway', 'Reaction pathway', 'Overview'), l('healthRelevance', 'Relevance to health and disease', 'Overview'), ...common()]
  },
  food: {
    type: 'food', label: 'Food', plural: 'Foods', titleKey: 'name', nav: 'foods',
    fields: [
      t('name', 'Food name', 'Identity'), tx('botanicalName', 'Scientific / botanical name', 'Identity'), tx('foodCategory', 'Food category', 'Identity'),
      { key: 'local', label: 'Locally available Tanzanian / traditional food', kind: 'bool', section: 'Identity' },
      l('description', 'Description', 'Overview'),
      { key: 'per100g', label: 'Composition basis', kind: 'select', options: ['per 100 g', 'per serving'], section: 'Nutrition' },
      { key: 'kcal', label: 'Calories (kcal)', kind: 'number', section: 'Nutrition' }, { key: 'protein', label: 'Protein (g)', kind: 'number', section: 'Nutrition' },
      { key: 'carbs', label: 'Carbohydrates (g)', kind: 'number', section: 'Nutrition' }, { key: 'fat', label: 'Fat (g)', kind: 'number', section: 'Nutrition' },
      { key: 'fiber', label: 'Fiber (g)', kind: 'number', section: 'Nutrition' },
      li('vitaminsText', 'Vitamins', 'Nutrition'), li('mineralsText', 'Minerals', 'Nutrition'), li('compounds', 'Antioxidants & other compounds', 'Nutrition'),
      l('benefits', 'Potential health benefits', 'Health'), l('risks', 'Potential health risks', 'Health', true), l('allergies', 'Allergies', 'Health', true),
      l('dietaryConsiderations', 'Relevant diseases and dietary considerations', 'Health'),
      l('preparation', 'Preparation methods', 'Practical'), l('cookingEffects', 'Cooking effects on nutrients', 'Practical'), l('storage', 'Storage', 'Practical'),
      ev(), rf('vitamins', 'Vitamins it supplies', ['vitamin']), rf('minerals', 'Minerals it supplies', ['mineral']), rf('diseases', 'Related diseases', ['disease']), ...common()
    ]
  },
  herb: {
    type: 'herb', label: 'Herb / medicinal plant', plural: 'Herbs', titleKey: 'name', nav: 'herbs',
    fields: [
      t('name', 'Common name', 'Identity'), tx('botanicalName', 'Botanical name', 'Identity'), tx('family', 'Plant family', 'Identity'),
      li('localNames', 'Other local names', 'Identity'),
      { key: 'african', label: 'African / Tanzanian medicinal plant', kind: 'bool', section: 'Identity' },
      tx('origin', 'Geographic origin', 'Identity'),
      l('description', 'Plant description', 'Overview'), tx('photos', 'Photograph media ids (comma separated)', 'Media'),
      li('partsUsed', 'Parts traditionally used', 'Traditional use'), l('traditionalUses', 'Traditional medicinal applications', 'Traditional use'),
      li('compounds', 'Known chemical compounds', 'Science'), l('mechanisms', 'Investigated biological mechanisms', 'Science'),
      l('benefits', 'Potential health benefits', 'Science'), l('scientificEvidence', 'Available scientific evidence', 'Evidence'),
      l('safety', 'Safety information', 'Safety', true), li('sideEffects', 'Known side effects', 'Safety', true), l('toxicity', 'Toxicity information', 'Safety', true),
      l('drugInteractions', 'Drug interactions', 'Safety', true), l('pregnancy', 'Pregnancy and breastfeeding warnings', 'Safety', true),
      l('contraindications', 'Contraindications', 'Safety', true), l('preparation', 'Preparation (only where reliable sources support it)', 'Practical'),
      ev(), rf('diseases', 'Associated diseases', ['disease']), ...common()
    ]
  },
  vitamin: {
    type: 'vitamin', label: 'Vitamin', plural: 'Vitamins', titleKey: 'name', nav: 'vitamins',
    fields: [
      t('name', 'Name', 'Identity'), tx('chemicalName', 'Chemical name', 'Identity'), li('altNames', 'Alternative names', 'Identity'),
      { key: 'classification', label: 'Classification', kind: 'select', options: ['fat-soluble', 'water-soluble'], section: 'Identity' },
      l('functions', 'Biological functions', 'Physiology'), l('absorption', 'Absorption', 'Physiology'), l('metabolism', 'Metabolism', 'Physiology'), l('storage', 'Storage', 'Physiology'),
      li('foodSources', 'Food sources', 'Nutrition'), l('requirements', 'Daily requirements by age and population', 'Nutrition'),
      li('deficiencySymptoms', 'Deficiency symptoms', 'Deficiency'), li('deficiencyCauses', 'Causes of deficiency', 'Deficiency'), l('labAssessment', 'Laboratory assessment', 'Deficiency'),
      l('toxicity', 'Excess intake and toxicity', 'Safety', true), l('interactions', 'Interactions', 'Safety', true), l('supplementSafety', 'Supplementation safety', 'Safety', true),
      l('clinicalApplications', 'Potential clinical applications', 'Evidence'), l('canCannot', 'What it can and cannot do', 'Evidence'), l('scientificEvidence', 'Scientific evidence', 'Evidence'),
      l('pathways', 'Relevant biochemical pathways', 'Physiology'), ev(),
      rf('diseases', 'Related diseases', ['disease']), rf('foodRefs', 'Food sources (records)', ['food']), ...common()
    ]
  },
  mineral: {
    type: 'mineral', label: 'Mineral', plural: 'Minerals', titleKey: 'name', nav: 'minerals',
    fields: [
      t('name', 'Name', 'Identity'), tx('symbol', 'Symbol', 'Identity'),
      l('summary', 'What it is', 'Overview'),
      l('functions', 'Biological functions', 'Physiology'), l('absorption', 'Absorption', 'Physiology'), l('metabolism', 'Metabolism', 'Physiology'),
      li('foodSources', 'Food sources', 'Nutrition'), l('requirements', 'Recommended intake', 'Nutrition'),
      l('deficiency', 'Deficiency', 'Deficiency'), li('deficiencySymptoms', 'Deficiency symptoms', 'Deficiency'), l('labAssessment', 'Laboratory assessment', 'Deficiency'),
      l('toxicity', 'Toxicity and excess', 'Safety', true), li('toxicitySymptoms', 'Toxicity symptoms', 'Safety', true),
      l('interactions', 'Interactions with vitamins and other minerals', 'Safety', true), l('supplementation', 'Supplementation considerations', 'Safety', true),
      l('clinicalEvidence', 'Clinical evidence', 'Evidence'), ev(),
      rf('diseases', 'Relevant diseases', ['disease']), rf('interactsWith', 'Interacts with', ['mineral', 'vitamin']), rf('foodRefs', 'Food sources (records)', ['food']), ...common()
    ]
  },
  supplement: {
    type: 'supplement', label: 'Supplement', plural: 'Supplements', titleKey: 'name', nav: 'supplements',
    fields: [
      t('name', 'Name', 'Identity'), li('ingredients', 'Ingredients', 'Identity'), l('functions', 'Biological functions', 'Overview'),
      l('research', 'Research', 'Evidence'), ev('evidence', 'Evidence quality'), l('benefits', 'Potential benefits', 'Evidence'),
      l('safety', 'Safety', 'Safety', true), li('sideEffects', 'Side effects', 'Safety', true), l('interactions', 'Interactions', 'Safety', true), l('contraindications', 'Contraindications', 'Safety', true),
      rf('diseases', 'Related diseases', ['disease']), ...common()
    ]
  },
  medicine: {
    type: 'medicine', label: 'Medicine', plural: 'Pharmacology', titleKey: 'name', nav: 'pharmacology',
    fields: [
      t('name', 'Generic name', 'Identity'), tx('drugClass', 'Drug class', 'Identity'), l('mechanism', 'Mechanism of action', 'Pharmacology'),
      li('indications', 'Approved indications', 'Pharmacology'), l('contraindications', 'Contraindications', 'Safety', true), li('sideEffects', 'Side effects', 'Safety', true),
      l('interactions', 'Interactions', 'Safety', true), l('warnings', 'Warnings', 'Safety', true), l('monitoring', 'Relevant monitoring', 'Safety'),
      tx('prescribingInfo', 'Authoritative prescribing information (URL)', 'Evidence'),
      rf('diseases', 'Related diseases', ['disease']), ...common()
    ]
  },
  chapter: {
    type: 'chapter', label: 'Book chapter / section', plural: 'Medical Library', titleKey: 'title', nav: 'library',
    fields: [
      t('title', 'Title', 'Identity'),
      { key: 'level', label: 'Level', kind: 'select', options: ['part', 'chapter', 'section', 'subsection'], section: 'Structure' },
      { key: 'parent', label: 'Parent (record id)', kind: 'text', section: 'Structure' },
      { key: 'order', label: 'Order', kind: 'number', section: 'Structure' },
      l('body', 'Text', 'Content'), li('glossary', 'Glossary (term: definition per line)', 'Content'), li('furtherReading', 'Further reading', 'Content'),
      ...common()
    ]
  },
  quiz: {
    type: 'quiz', label: 'Quiz question', plural: 'Quizzes', titleKey: 'question', nav: 'quizzes',
    fields: [
      t('question', 'Question / flashcard front', 'Question'),
      { key: 'kind', label: 'Kind', kind: 'select', options: ['multiple-choice', 'true-false', 'flashcard', 'anatomy-id'], section: 'Question' },
      { key: 'difficulty', label: 'Difficulty', kind: 'select', options: ['beginner', 'intermediate', 'advanced'], section: 'Question' },
      { key: 'topic', label: 'Topic / chapter tag', kind: 'text', section: 'Question' },
      li('options', 'Answer options (one per line)', 'Answer'),
      { key: 'correct', label: 'Correct option number (1-based) — or "true"/"false"', kind: 'text', section: 'Answer' },
      l('answer', 'Flashcard back / answer', 'Answer'), l('explanation', 'Explanation', 'Answer'),
      rf('about', 'About record', ['disease', 'anatomy', 'organ', 'vitamin', 'mineral', 'food', 'herb', 'physiology', 'biochemistry', 'chapter'])
    ]
  },
  reference: {
    type: 'reference', label: 'Reference', plural: 'References', titleKey: 'title', nav: 'library',
    fields: [
      { key: 'title', label: 'Title', kind: 'text', section: 'Citation' }, tx('authors', 'Author(s)', 'Citation'), tx('published', 'Publication date', 'Citation'),
      tx('source', 'Journal or organization', 'Citation'), tx('doi', 'DOI', 'Citation'), tx('url', 'URL', 'Citation'),
      ev('evidence', 'Evidence classification'), { key: 'verified', label: 'Link/citation verified by editor', kind: 'bool', section: 'Citation' },
      { key: 'outdated', label: 'Outdated', kind: 'bool', section: 'Citation' }, rf('relatedContent', 'Related content', ['disease', 'vitamin', 'mineral', 'herb', 'food', 'supplement', 'medicine', 'anatomy', 'organ', 'chapter'])
    ]
  },
  media: {
    type: 'media', label: 'Media file', plural: 'Media', titleKey: 'title', nav: 'library',
    fields: [
      { key: 'title', label: 'Title', kind: 'text', section: 'Identity' },
      { key: 'kind', label: 'Kind', kind: 'select', options: ['image', 'video', 'animation', 'document'], section: 'Identity' },
      tx('mime', 'MIME type', 'Identity'), tx('sizeBytes', 'Size (bytes)', 'Identity'), tx('sha256', 'SHA-256', 'Identity'),
      tx('driveFileId', 'Google Drive file id', 'Cloud'), tx('license', 'License / source', 'Identity'), t('caption', 'Caption', 'Identity'), tx('alt', 'Alt text', 'Identity')
    ]
  },
  category: {
    type: 'category', label: 'Body-system category', plural: 'Body Systems', titleKey: 'name', nav: 'systems',
    fields: [t('name', 'Name', 'Identity'), l('description', 'Description', 'Identity'), tx('icon', 'Icon (emoji)', 'Identity'),
      { key: 'order', label: 'Order', kind: 'number', section: 'Identity' }]
  }
};

export const CONTENT_TYPES = Object.keys(TYPE_DEFS) as ContentType[];

/** Types an administrator edits as "records" with draft/publish lifecycle. */
export type Status = 'draft' | 'published' | 'archived';
export type ReviewStatus = 'unreviewed' | 'in-review' | 'reviewed' | 'outdated';

export interface CustomField extends FieldDef { type: ContentType }

export interface RecordBase {
  id: string;
  type: ContentType;
  status: Status;
  review: ReviewStatus;
  categoryIds: string[];
  data: Record<string, any>;
  rev: number;              // local edit counter
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  deleted?: boolean;        // tombstone (kept for sync)
}

export function fieldsFor(type: ContentType, custom: CustomField[] = []): FieldDef[] {
  return [...TYPE_DEFS[type].fields, ...custom.filter(c => c.type === type)];
}

/** Resolve a bilingual value; `missing` tells the UI to show "not available in this language". */
export function pickLang(v: any, lang: Lang): { text: string; missing: boolean } {
  if (v == null) return { text: '', missing: true };
  if (typeof v === 'string') return { text: v, missing: false };
  const s = (v[lang] ?? '').toString();
  return { text: s, missing: s.trim() === '' };
}

export function recordTitle(r: RecordBase, lang: Lang, custom?: CustomField[]): { text: string; missing: boolean; fallback: string } {
  const key = TYPE_DEFS[r.type].titleKey;
  const v = r.data[key];
  const p = pickLang(v, lang);
  const other = pickLang(v, lang === 'en' ? 'sw' : 'en');
  return { ...p, fallback: other.text };
}

export function listItems(s: string | undefined): string[] {
  return (s ?? '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
}

/** Translation completeness of a record: fraction of non-empty EN bilingual fields that also have SW. */
export function translationStatus(r: RecordBase, custom: CustomField[] = []): { en: number; sw: number; complete: boolean } {
  let en = 0, sw = 0;
  for (const f of fieldsFor(r.type, custom)) {
    if (!f.kind.startsWith('bi-')) continue;
    const v = r.data[f.key] ?? {};
    if ((v.en ?? '').trim()) en++;
    if ((v.sw ?? '').trim()) sw++;
  }
  return { en, sw, complete: en > 0 && sw >= en };
}
