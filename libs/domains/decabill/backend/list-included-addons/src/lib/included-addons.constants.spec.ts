import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { INCLUDED_ADDONS } from './included-addons.constants';

const CONTRIBUTORS = join(__dirname, '../../../../contributors');

describe('INCLUDED_ADDONS', () => {
  it('contain every commercial contributor of the repository', () => {
    const commercial = readdirSync(CONTRIBUTORS).filter((key) => {
      const project = join(CONTRIBUTORS, key, 'backend/project.json');

      return existsSync(project) && readFileSync(project, 'utf8').includes('"license:busl"');
    });

    expect(INCLUDED_ADDONS.map(({ key }) => key).sort()).toEqual(commercial.sort());
  });
});
