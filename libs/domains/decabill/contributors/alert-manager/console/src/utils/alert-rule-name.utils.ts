/** Predefined rules are declared in both languages; all others have one name. */
export function localizedRuleName(name: string, nameDe: string | null, locale: string): string {
  return (locale.toLowerCase().startsWith('de') && nameDe) || name;
}
