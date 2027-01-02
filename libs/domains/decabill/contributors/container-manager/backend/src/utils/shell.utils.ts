export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function base64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}
