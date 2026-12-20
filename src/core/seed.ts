import { Repo, NavItem } from './repo';
import { ContentType } from './schema';

// Stable, human-readable IDs for structural records. Because they are deterministic, two independent
// installations that import each other's packages merge cleanly instead of duplicating categories.

const CATS: [string, string, string, string][] = [
  ['head-brain', 'Head and Brain', 'Kichwa na Ubongo', '🧠'],
  ['eyes', 'Eyes and Vision', 'Macho na Uoni', '👁️'],
  ['ears', 'Ears and Hearing', 'Masikio na Usikivu', '👂'],
  ['nose-respiratory', 'Nose and Respiratory System', 'Pua na Mfumo wa Upumuaji', '🫁'],
  ['mouth-teeth', 'Mouth and Teeth', 'Mdomo na Meno', '🦷'],
  ['heart-cardiovascular', 'Heart and Cardiovascular System', 'Moyo na Mfumo wa Mzunguko wa Damu', '❤️'],
  ['blood', 'Blood', 'Damu', '🩸'],
  ['digestive', 'Digestive System', 'Mfumo wa Usagaji Chakula', '🍽️'],
  ['liver-gallbladder', 'Liver and Gallbladder', 'Ini na Kibofu cha Nyongo', '🟤'],
  ['pancreas', 'Pancreas', 'Kongosho', '🥜'],
  ['kidneys-urinary', 'Kidneys and Urinary System', 'Figo na Mfumo wa Mkojo', '💧'],
  ['reproductive', 'Reproductive System', 'Mfumo wa Uzazi', '🌱'],
  ['endocrine', 'Hormones and Endocrine System', 'Homoni na Mfumo wa Vichocheo', '⚗️'],
  ['bones', 'Bones and Skeleton', 'Mifupa na Kiunzi cha Mwili', '🦴'],
  ['muscles-joints', 'Muscles and Joints', 'Misuli na Viungo', '💪'],
  ['skin-hair', 'Skin and Hair', 'Ngozi na Nywele', '🧴'],
  ['immune', 'Immune System', 'Mfumo wa Kinga', '🛡️'],
  ['lymphatic', 'Lymphatic System', 'Mfumo wa Limfu', '🌿'],
  ['mental-health', 'Mental Health and Psychology', 'Afya ya Akili na Saikolojia', '🧘'],
  ['metabolism', 'Metabolism', 'Umetaboli wa Mwili', '🔥'],
  ['general', 'General Health', 'Afya kwa Ujumla', '✚']
];

export const NAV_DEFAULTS: NavItem[] = [
  ['home', 'Home', 'Mwanzo', '/'], ['anatomy', 'Human Anatomy', 'Anatomia ya Binadamu', '/anatomy'], ['physiology', 'Physiology', 'Fiziolojia', '/browse/physiology'],
  ['diseases', 'Diseases', 'Magonjwa', '/browse/disease'], ['biochemistry', 'Biochemistry', 'Kemia ya Mwili', '/browse/biochemistry'],
  ['nutrition', 'Nutrition', 'Lishe', '/nutrition'], ['foods', 'Foods', 'Vyakula', '/browse/food'], ['herbs', 'Herbs', 'Mitishamba', '/browse/herb'],
  ['vitamins', 'Vitamins', 'Vitamini', '/browse/vitamin'], ['minerals', 'Minerals', 'Madini', '/browse/mineral'], ['supplements', 'Supplements', 'Virutubisho', '/browse/supplement'],
  ['pharmacology', 'Pharmacology', 'Famasia ya Dawa', '/browse/medicine'], ['systems', 'Body Systems', 'Mifumo ya Mwili', '/systems'],
  ['library', 'Medical Library', 'Maktaba ya Tiba', '/library'], ['quizzes', 'Quizzes and Learning', 'Maswali na Kujifunza', '/learn'],
  ['search', 'Search', 'Tafuta', '/search'], ['bookmarks', 'Bookmarks', 'Alama', '/bookmarks'], ['settings', 'Settings', 'Mipangilio', '/settings']
].map(([id, en, sw, route], i) => ({ id, label: { en, sw }, route, enabled: true, order: i }));

const BOOK: { part: [string, string]; chapters: [string, string][] }[] = [
  { part: ['Understanding the Human Body', 'Kuelewa Mwili wa Binadamu'], chapters: [['Introduction to Human Biology', 'Utangulizi wa Biolojia ya Binadamu'], ['Cells and Tissues', 'Seli na Tishu'], ['Human Anatomy', 'Anatomia ya Binadamu'], ['Human Physiology', 'Fiziolojia ya Binadamu']] },
  { part: ['Biochemistry and Nutrition', 'Kemia ya Mwili na Lishe'], chapters: [['Proteins and Amino Acids', 'Protini na Asidi Amino'], ['Carbohydrates and Metabolism', 'Wanga na Umetaboli'], ['Fats and Essential Fatty Acids', 'Mafuta na Asidi za Mafuta Muhimu'], ['Vitamins', 'Vitamini'], ['Minerals', 'Madini'], ['Enzymes and Hormones', 'Vimeng\'enya na Homoni']] },
  { part: ['Diseases and Pathology', 'Magonjwa na Patholojia'], chapters: [['Understanding Disease', 'Kuelewa Ugonjwa'], ['Inflammation', 'Uvimbe'], ['Cardiovascular Diseases', 'Magonjwa ya Moyo na Mishipa ya Damu'], ['Digestive Diseases', 'Magonjwa ya Mfumo wa Usagaji Chakula'], ['Endocrine Disorders', 'Matatizo ya Homoni']] },
  { part: ['Food and Natural Health', 'Chakula na Afya Asilia'], chapters: [['Nutritional Foundations', 'Misingi ya Lishe'], ['Medicinal Plants', 'Mimea ya Tiba'], ['Herbal Medicine', 'Tiba ya Mitishamba'], ['Food and Health', 'Chakula na Afya'], ['Scientific Evaluation of Natural Health Interventions', 'Tathmini ya Kisayansi ya Tiba Asilia']] }
];

const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** Installs structure only (categories, navigation, book outline). No medical claims. Idempotent. */
export async function installStructure(repo: Repo) {
  let created = 0;
  for (const [i, [slug, en, sw, icon]] of CATS.entries()) {
    const id = `cat-${slug}`;
    if (repo.getRaw(id)) continue;
    await repo.create('category', { name: { en, sw }, icon, order: i }, { id, status: 'published', review: 'reviewed' });
    created++;
  }
  let order = 0;
  for (const [pi, p] of BOOK.entries()) {
    const pid = `book-part-${pi + 1}`;
    if (!repo.getRaw(pid)) { await repo.create('chapter', { title: { en: `Part ${roman[pi]}: ${p.part[0]}`, sw: `Sehemu ya ${roman[pi]}: ${p.part[1]}` }, level: 'part', parent: '', order: order, body: {}, glossary: {}, furtherReading: {} }, { id: pid, status: 'draft' }); created++; }
    order++;
  }
  let n = 0;
  for (const [pi, p] of BOOK.entries()) for (const [en, sw] of p.chapters) {
    n++;
    const cid = `book-ch-${n}`;
    if (!repo.getRaw(cid)) { await repo.create('chapter', { title: { en: `Chapter ${n}: ${en}`, sw: `Sura ya ${n}: ${sw}` }, level: 'chapter', parent: `book-part-${pi + 1}`, order: order, body: {}, glossary: {}, furtherReading: {} }, { id: cid, status: 'draft' }); created++; }
    order++;
  }
  if (repo.nav.length === 0) await repo.saveNav(NAV_DEFAULTS);
  return created;
}

// ---------------------------------------------------------------------------------------------
// Optional starter pack: a few widely-established facts so the anatomy explorer has something to show.
// Everything is DRAFT + UNREVIEWED, English only (Swahili names for organs), with a primary-source reference.
// Administrators must review before publishing. It exists to demonstrate the data model, not to replace curation.
// ---------------------------------------------------------------------------------------------
const nl = (...a: string[]) => a.join('\n');
const ORGANS: { slug: string; en: string; sw: string; latin: string; loc: string; fn: string[]; layer?: string }[] = [
  { slug: 'brain', en: 'Brain', sw: 'Ubongo', latin: 'Encephalon', loc: 'Inside the skull (cranial cavity).', fn: ['Processes sensory information', 'Coordinates movement', 'Supports thought, memory and language', 'Regulates vital functions such as breathing and heart rate through the brainstem'] },
  { slug: 'heart', en: 'Heart', sw: 'Moyo', latin: 'Cor', loc: 'In the chest between the lungs, slightly to the left of the midline.', fn: ['Pumps blood to the lungs (pulmonary circulation) and to the body (systemic circulation)', 'Has four chambers: two atria and two ventricles'] },
  { slug: 'lungs', en: 'Lungs', sw: 'Mapafu', latin: 'Pulmones', loc: 'In the chest cavity, one on each side of the heart.', fn: ['Exchange gases: oxygen enters the blood and carbon dioxide leaves it at the alveoli'] },
  { slug: 'liver', en: 'Liver', sw: 'Ini', latin: 'Hepar', loc: 'Upper right abdomen, beneath the diaphragm.', fn: ['Processes nutrients absorbed from the gut', 'Produces bile', 'Makes many blood proteins including albumin and clotting factors', 'Stores glycogen and some vitamins', 'Helps break down many drugs and toxins'] },
  { slug: 'stomach', en: 'Stomach', sw: 'Tumbo', latin: 'Ventriculus (gaster)', loc: 'Upper left abdomen, between the oesophagus and the small intestine.', fn: ['Stores and mixes food with gastric acid and enzymes', 'Begins protein digestion', 'Releases partly digested food (chyme) into the duodenum'] },
  { slug: 'kidneys', en: 'Kidneys', sw: 'Figo', latin: 'Renes', loc: 'One on each side of the spine, behind the abdominal cavity, around the level of the lowest ribs.', fn: ['Filter blood and form urine', 'Regulate fluid, electrolyte and acid–base balance', 'Produce erythropoietin and renin', 'Help activate vitamin D'] },
  { slug: 'intestines', en: 'Intestines', sw: 'Utumbo', latin: 'Intestinum', loc: 'Abdomen, below the stomach.', fn: ['The small intestine digests and absorbs most nutrients', 'The large intestine absorbs water and electrolytes and forms stool'] },
  { slug: 'bladder', en: 'Urinary bladder', sw: 'Kibofu cha mkojo', latin: 'Vesica urinaria', loc: 'In the pelvis.', fn: ['Stores urine until it is passed out of the body'] }
];

export async function installStarterPack(repo: Repo) {
  let n = 0;
  const ref = 'ref-nih-ods-magnesium';
  if (!repo.getRaw(ref)) {
    await repo.create('reference', { title: 'Magnesium – Health Professional Fact Sheet', authors: '', published: '', source: 'NIH Office of Dietary Supplements', doi: '', url: 'https://ods.od.nih.gov/factsheets/Magnesium-HealthProfessional/', evidence: 'A', verified: false, outdated: false, relatedContent: ['mineral-magnesium'] }, { id: ref, review: 'unreviewed' }); n++;
  }
  for (const o of ORGANS) {
    const id = `organ-${o.slug}`;
    if (repo.getRaw(id)) continue;
    await repo.create('organ', {
      name: { en: o.en, sw: o.sw }, scientificName: o.latin, diagramId: o.slug,
      description: {}, location: { en: o.loc }, functions: { en: o.fn.join('\n') }, hormonesEnzymes: {}, pathologyNote: {}, diseases: [], references: [], related: []
    }, { id, status: 'draft', categoryIds: [] }); n++;
  }
  const mg = 'mineral-magnesium';
  if (!repo.getRaw(mg)) {
    await repo.create('mineral', {
      name: { en: 'Magnesium', sw: '' }, symbol: 'Mg',
      summary: { en: 'An essential mineral needed in many body processes, including muscle and nerve function and bone health.' },
      functions: { en: 'Acts as a cofactor in hundreds of enzyme systems; involved in energy (ATP) metabolism, protein and DNA synthesis, muscle contraction and relaxation, nerve signalling, blood pressure regulation and bone structure.' },
      foodSources: { en: nl('Pumpkin seeds', 'Chia seeds', 'Almonds', 'Cashews', 'Peanuts', 'Spinach', 'Black beans', 'Whole grains') },
      requirements: { en: 'Adult recommended dietary allowance is roughly 310–320 mg/day for women and 400–420 mg/day for men (varies by age, pregnancy and lactation). Check the cited fact sheet for exact values by age.' },
      toxicity: { en: 'Magnesium from food is not known to cause harm in people with healthy kidneys. Supplements and magnesium-containing medicines can cause diarrhoea, nausea and abdominal cramps; very high intakes can cause serious toxicity, mainly when kidney function is reduced. The upper limit for supplemental magnesium in adults is 350 mg/day.' },
      interactions: { en: 'Magnesium supplements can reduce absorption of some antibiotics (e.g. tetracyclines, quinolones) and bisphosphonates. Some diuretics and long-term proton-pump inhibitors can lower magnesium levels.' },
      deficiency: {}, deficiencySymptoms: {}, labAssessment: {}, toxicitySymptoms: {}, supplementation: {}, clinicalEvidence: {}, metabolism: {}, absorption: {},
      references: [ref], related: [], diseases: [], interactsWith: [], foodRefs: []
    }, { id: mg, status: 'draft', categoryIds: ['cat-metabolism', 'cat-muscles-joints'] }); n++;
  }
  return n;
}

export const STARTER_TYPES: ContentType[] = ['organ', 'mineral', 'reference'];
