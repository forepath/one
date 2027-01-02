/** The 7 characters that are printed on documents, or all 40. */
export function isDocumentId(text: string): boolean {
  return /^([a-f0-9]{7}|[a-f0-9]{40})$/i.test(text.trim());
}
