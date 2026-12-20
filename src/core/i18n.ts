import { Lang } from './schema';

// Fixed UI translations (menus, buttons). Medical/educational CONTENT is never translated here:
// it lives in independent per-language fields and is flagged when missing.
const S: Record<string, { en: string; sw: string }> = {
  home: { en: 'Home', sw: 'Mwanzo' },
  anatomy: { en: 'Human Anatomy', sw: 'Anatomia ya Binadamu' },
  physiology: { en: 'Physiology', sw: 'Fiziolojia' },
  diseases: { en: 'Diseases', sw: 'Magonjwa' },
  biochemistry: { en: 'Biochemistry', sw: 'Kemia ya Mwili' },
  nutrition: { en: 'Nutrition', sw: 'Lishe' },
  foods: { en: 'Foods', sw: 'Vyakula' },
  herbs: { en: 'Herbs', sw: 'Mitishamba' },
  vitamins: { en: 'Vitamins', sw: 'Vitamini' },
  minerals: { en: 'Minerals', sw: 'Madini' },
  supplements: { en: 'Supplements', sw: 'Virutubisho' },
  pharmacology: { en: 'Pharmacology', sw: 'Famasia ya Dawa' },
  systems: { en: 'Body Systems', sw: 'Mifumo ya Mwili' },
  library: { en: 'Medical Library', sw: 'Maktaba ya Tiba' },
  quizzes: { en: 'Quizzes and Learning', sw: 'Maswali na Kujifunza' },
  search: { en: 'Search', sw: 'Tafuta' },
  bookmarks: { en: 'Bookmarks', sw: 'Alama' },
  settings: { en: 'Settings', sw: 'Mipangilio' },
  admin: { en: 'Administrator', sw: 'Msimamizi' },
  language: { en: 'Language', sw: 'Lugha' },
  theme: { en: 'Theme', sw: 'Mandhari' },
  fontSize: { en: 'Font size', sw: 'Ukubwa wa maandishi' },
  light: { en: 'Light', sw: 'Mwanga' }, dark: { en: 'Dark', sw: 'Giza' },
  notAvailable: { en: 'This content is not yet available in English.', sw: 'Maudhui haya bado hayapatikani kwa Kiswahili.' },
  showingOther: { en: 'Showing the Kiswahili version instead.', sw: 'Inaonyesha toleo la Kiingereza badala yake.' },
  untitled: { en: 'Untitled', sw: 'Bila jina' },
  noRecords: { en: 'Nothing here yet. Content appears once an administrator publishes it or you import a database package.', sw: 'Bado hakuna kitu. Maudhui yataonekana msimamizi akichapisha au ukiingiza kifurushi cha hifadhidata.' },
  searchPlaceholder: { en: 'Search diseases, symptoms, foods, herbs, vitamins…', sw: 'Tafuta magonjwa, dalili, vyakula, mitishamba, vitamini…' },
  bookmark: { en: 'Bookmark', sw: 'Weka alama' }, bookmarked: { en: 'Bookmarked', sw: 'Imewekwa alama' },
  related: { en: 'Related', sw: 'Yanayohusiana' }, referencesLabel: { en: 'References', sw: 'Marejeo' },
  evidence: { en: 'Evidence', sw: 'Ushahidi' }, safety: { en: 'Safety', sw: 'Usalama' },
  draftNotice: { en: 'Draft – not yet reviewed', sw: 'Rasimu – haijakaguliwa' },
  unreviewedNotice: { en: 'This content has not been reviewed by a health professional.', sw: 'Maudhui haya hayajakaguliwa na mtaalamu wa afya.' },
  outdatedNotice: { en: 'This content is marked outdated.', sw: 'Maudhui haya yamewekwa alama kuwa yamepitwa na wakati.' },
  emergency: { en: 'Medical emergency warning', sw: 'Onyo la dharura ya kitabibu' },
  emergencyDefault: { en: 'If you or someone else may be in danger, seek emergency medical care immediately.', sw: 'Kama wewe au mtu mwingine yuko hatarini, tafuta huduma ya dharura ya matibabu mara moja.' },
  sync: { en: 'Sync', sw: 'Sawazisha' },
  offline: { en: 'Offline', sw: 'Nje ya mtandao' },
  save: { en: 'Save', sw: 'Hifadhi' }, cancel: { en: 'Cancel', sw: 'Ghairi' },
  continueReading: { en: 'Continue reading', sw: 'Endelea kusoma' },
  contents: { en: 'Contents', sw: 'Yaliyomo' },
  start: { en: 'Start', sw: 'Anza' }, next: { en: 'Next', sw: 'Ifuatayo' }, check: { en: 'Check answer', sw: 'Hakiki jibu' },
  correct: { en: 'Correct', sw: 'Sahihi' }, incorrect: { en: 'Not quite', sw: 'Si sahihi' },
  all: { en: 'All', sw: 'Zote' }
};

export const t = (key: string, lang: Lang): string => S[key]?.[lang] ?? S[key]?.en ?? key;
export const hasKey = (key: string) => key in S;
