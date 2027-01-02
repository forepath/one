/** Splits `@@name` sections. */
export function swarmSections(raw: string): Record<string, string> {
  const sections: Record<string, string> = {};
  let current = '';

  for (const line of raw.replace(/\r\n/g, '\n').split('\n')) {
    const marker = /^@@([a-z]+)$/.exec(line.trim());

    if (marker) {
      current = marker[1] as string;
      sections[current] = '';
    } else if (current) {
      sections[current] += `${line}\n`;
    }
  }

  return sections;
}
