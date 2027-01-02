/** Worker thread of `ContainerComposeFilesService`. Bundled as its own file next to `main.js` (webpack.config.cjs). */
import { parentPort } from 'node:worker_threads';

import { type ComposeJobRequest, runComposeJob } from '../utils/compose/compose-jobs.utils';

parentPort?.on('message', (request: ComposeJobRequest) => parentPort?.postMessage(runComposeJob(request)));
parentPort?.postMessage('ready');
