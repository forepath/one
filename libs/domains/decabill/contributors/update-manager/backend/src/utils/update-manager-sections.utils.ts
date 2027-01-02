/** Splits `@@name` sections (repeated names concatenate; text before the first marker is dropped). */
export function splitSections(stdout: string | undefined): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let current: string[] | null = null;

  for (const raw of (stdout ?? '').replace(/\r/g, '').split('\n')) {
    const marker = /^@@([a-z-]+)(?: (.*))?$/.exec(raw);

    if (marker) {
      const name = marker[2] !== undefined ? `${marker[1]}:${marker[2]}` : marker[1];

      current = sections.get(name) ?? [];
      sections.set(name, current);
      continue;
    }

    current?.push(raw);
  }

  return sections;
}
