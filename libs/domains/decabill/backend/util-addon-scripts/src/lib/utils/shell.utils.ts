/** A value as one word of a shell script. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** A text for `base64 -d` in a shell script. */
export function base64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}
