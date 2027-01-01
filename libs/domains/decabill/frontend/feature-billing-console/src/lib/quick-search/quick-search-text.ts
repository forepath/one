/** Lower case without accents, so "Ubersicht" finds "Übersicht". */
export function normalizeSearchText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').toLowerCase();
}

export function searchWords(query: string): string[] {
  return normalizeSearchText(query).split(/\s+/).filter(Boolean);
}

export function containsAllWords(texts: readonly (string | null | undefined)[], words: readonly string[]): boolean {
  const text = normalizeSearchText(texts.filter(Boolean).join(' '));

  return words.every((word) => text.includes(word));
}
