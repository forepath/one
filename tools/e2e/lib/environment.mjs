import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { assertAllowed } from './address.mjs';
import { productOf } from './products.mjs';

const execute = promisify(execFile);
const TIMEOUT_MS = 5_000;

async function isAnswering(address, request) {
  try {
    return (
      await request(assertAllowed(address), {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    ).ok;
  } catch {
    return false;
  }
}

async function readContainers(run) {
  const { stdout } = await run('docker', [
    'ps',
    '--format',
    '{{.Names}}|{{.Status}}',
  ]);

  return new Map(
    stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split('|')),
  );
}

/**
 * Says what runs, and how to start what is missing. It starts and stops nothing itself: a running application may
 * belong to somebody else.
 */
export async function checkEnvironment(
  name,
  { request = fetch, run = execute } = {},
) {
  const product = productOf(name);
  const containers = await readContainers(run);
  const [api, console, mailbox] = await Promise.all([
    isAnswering(`${product.api}/health`, request),
    isAnswering(product.console, request),
    isAnswering(`${product.mailbox}/api/v2/messages?limit=1`, request),
  ]);
  const problems = [
    ...[product.database, ...product.containers]
      .filter(
        (container) =>
          !containers.get(container)?.startsWith('Up') ||
          containers.get(container).includes('unhealthy'),
      )
      .map(
        (container) =>
          `${container}: ${containers.get(container) ?? 'does not run'}`,
      ),
    ...(api
      ? []
      : [`The API does not answer. Start it: npx nx run ${product.start.api}`]),
    ...(mailbox
      ? []
      : ['The mail catcher does not answer. It starts together with the API']),
  ];

  return {
    product: name,
    isReady: problems.length === 0,
    problems,
    console: console
      ? product.console
      : `does not run. Start it: npx nx run ${product.start.console}`,
  };
}
