import type { Tree } from '@nx/devkit';

import { createStructuredLibraries } from '../utils/structured-library';
import type { AreaGeneratorSchema } from './schema';

export async function areaGenerator(tree: Tree, options: AreaGeneratorSchema): Promise<void> {
  await createStructuredLibraries(tree, 'areas', options);
}

export default areaGenerator;
