#!/usr/bin/env node
// Tools for end-to-end tests on the local applications. See README.md.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { COMMANDS, isSuccessful, readInput, usage } from './lib/commands.mjs';
import { E2e } from './lib/e2e.mjs';

const e2e = new E2e(
  resolve(dirname(fileURLToPath(import.meta.url)), '../../.e2e'),
);
const [name, ...values] = process.argv.slice(2);

if (!name) {
  console.log(`Usage: node tools/e2e/e2e.mjs <command>\n\n${usage()}`);
  process.exit(2);
}

try {
  const input = readInput(name, values);
  const result = await COMMANDS[name].run(e2e, input);

  console.log(JSON.stringify(result, null, 2));
  process.exitCode = isSuccessful(name, result) ? 0 : 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await e2e.stop();
}
