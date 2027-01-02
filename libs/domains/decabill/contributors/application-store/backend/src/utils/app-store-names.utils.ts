import { generateNameCandidate } from '@forepath/shared/backend/util-hostnames';

import { INGRESS_INSTALLATION_NAME } from '../constants/application-store.constants';

/**
 * A free installation name like the readable part of generated hostnames (`adjective-noun`). Nothing is reserved: a name
 * taken in the meantime is refused by the install like a typed one.
 */
export function freeName(rows: ReadonlyArray<{ name: string }>): string {
  const taken = new Set(rows.map((row) => row.name));

  taken.add(INGRESS_INSTALLATION_NAME);

  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = generateNameCandidate();

    if (!taken.has(candidate)) return candidate;
  }

  const base = generateNameCandidate();
  let counter = 2;

  while (taken.has(`${base}-${counter}`)) counter++;

  return `${base}-${counter}`;
}
