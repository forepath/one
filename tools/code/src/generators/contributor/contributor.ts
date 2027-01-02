import type { Tree } from '@nx/devkit';

import { createStructuredLibraries } from '../utils/structured-library';
import type { ContributorGeneratorSchema } from './schema';

export async function contributorGenerator(tree: Tree, options: ContributorGeneratorSchema): Promise<void> {
  await createStructuredLibraries(tree, 'contributors', options);
}

export default contributorGenerator;
