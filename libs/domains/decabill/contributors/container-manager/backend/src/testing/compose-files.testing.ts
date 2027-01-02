import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { buildSync } from 'esbuild';

import { ContainerComposeFilesService } from '../services/projects/container-compose-files.service';
import type { ComposeJobOwner } from '../types/compose-files.types';
import {
  type ComposeJobArgs,
  type ComposeJobName,
  type ComposeJobResult,
  composeJobValue,
  runComposeJob,
} from '../utils/compose/compose-jobs.utils';

/** For specs of other services (and fake timers): the same work without a thread. */
export class InlineComposeFilesService extends ContainerComposeFilesService {
  override async run<K extends ComposeJobName>(
    _owner: ComposeJobOwner,
    name: K,
    ...args: ComposeJobArgs<K>
  ): Promise<ComposeJobResult<K>> {
    return composeJobValue(runComposeJob({ name, args })) as ComposeJobResult<K>;
  }
}

/** The real worker, bundled as in the build of the app. */
export function buildComposeWorker(): { file: string; remove: () => void } {
  const directory = mkdtempSync(join(tmpdir(), 'compose-worker-'));
  const file = join(directory, 'container-compose.worker.js');

  buildSync({
    entryPoints: [resolve(__dirname, '../workers/container-compose.worker.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: file,
  });

  return { file, remove: () => rmSync(directory, { recursive: true, force: true }) };
}
