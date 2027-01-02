import { REMOVED_CONTRIBUTORS_COMMAND } from '@forepath/shared/backend/util-contributor-packages';

import { bootstrap } from './bootstrap';
import { showRemovedContributors } from './removed-contributors';

const [command, ...args] = process.argv.slice(2);
const start = command === REMOVED_CONTRIBUTORS_COMMAND ? showRemovedContributors(args) : bootstrap();

void start;
