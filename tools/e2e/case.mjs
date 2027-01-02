import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { E2e } from './lib/e2e.mjs';

/** Runs a case with the tools and closes the browser afterwards. What it created is removed by `clean-up`. */
export async function e2eCase(run) {
  const e2e = new E2e(
    resolve(dirname(fileURLToPath(import.meta.url)), '../../.e2e'),
  );

  try {
    await run(e2e);
  } finally {
    await e2e.stop();
  }
}
