import { MODULE_METADATA } from '@nestjs/common/constants';

import { SCRIPT_CHILD_ADDONS, SCRIPT_USAGE } from '../../scripts/constants/scripts.tokens';

import { ScriptsHostModule } from './scripts-host.module';

describe('ScriptsHostModule', () => {
  it('only offers what the area scripts needs', () => {
    expect(Reflect.getMetadata(MODULE_METADATA.EXPORTS, ScriptsHostModule)).toEqual([
      SCRIPT_USAGE,
      SCRIPT_CHILD_ADDONS,
    ]);
  });
});
