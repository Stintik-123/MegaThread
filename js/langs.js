// Список языков интерфейса MegaThread (29 самых популярных языков мира).
// Код языка используется как имя файла /i18n/<code>.json.
// При добавлении языка не забудьте также обновить список кодов в раннем
// скрипте <html lang> в index.html и functions/_lib/layout.js.

export const LANGS = [
  { code: 'ru', name: 'Русский', en: 'Russian' },
  { code: 'en', name: 'English', en: 'English' },
  { code: 'zh', name: '中文', en: 'Chinese' },
  { code: 'hi', name: 'हिन्दी', en: 'Hindi' },
  { code: 'es', name: 'Español', en: 'Spanish' },
  { code: 'ar', name: 'العربية', en: 'Arabic' },
  { code: 'fr', name: 'Français', en: 'French' },
  { code: 'pt', name: 'Português', en: 'Portuguese' },
  { code: 'id', name: 'Bahasa Indonesia', en: 'Indonesian' },
  { code: 'ja', name: '日本語', en: 'Japanese' },
  { code: 'ko', name: '한국어', en: 'Korean' },
  { code: 'de', name: 'Deutsch', en: 'German' },
  { code: 'tr', name: 'Türkçe', en: 'Turkish' },
  { code: 'vi', name: 'Tiếng Việt', en: 'Vietnamese' },
  { code: 'it', name: 'Italiano', en: 'Italian' },
  { code: 'pl', name: 'Polski', en: 'Polish' },
  { code: 'uk', name: 'Українська', en: 'Ukrainian' },
  { code: 'nl', name: 'Nederlands', en: 'Dutch' },
  { code: 'th', name: 'ไทย', en: 'Thai' },
  { code: 'fa', name: 'فارسی', en: 'Persian' },
  { code: 'he', name: 'עברית', en: 'Hebrew' },
  { code: 'sv', name: 'Svenska', en: 'Swedish' },
  { code: 'cs', name: 'Čeština', en: 'Czech' },
  { code: 'ro', name: 'Română', en: 'Romanian' },
  { code: 'hu', name: 'Magyar', en: 'Hungarian' },
  { code: 'el', name: 'Ελληνικά', en: 'Greek' },
  { code: 'da', name: 'Dansk', en: 'Danish' },
  { code: 'fi', name: 'Suomi', en: 'Finnish' },
  { code: 'no', name: 'Norsk', en: 'Norwegian' },
];

export const RTL_LANGS = ['ar', 'fa', 'he'];

/** Код для Google Translate (у китайского нужен регион). */
export function googleCode(code) {
  if (code === 'zh') return 'zh-CN';
  if (code === 'no') return 'no';
  return code;
}
