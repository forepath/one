/** Name of the setting with the text in one language, for example `..._TEXT_DE`. */
export function localizedSettingKey(key: string, language: string): string {
  return `${key}_${language.toUpperCase()}`;
}
