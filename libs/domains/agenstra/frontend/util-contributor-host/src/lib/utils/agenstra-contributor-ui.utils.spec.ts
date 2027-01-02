import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import { AGENSTRA_UI_API_VERSIONS } from '../constants/host-api.constants';
import { toolCallUi } from '../constants/ui-contributions.constants';

import { defineAgenstraAreaUi, defineAgenstraContributorUi } from './agenstra-contributor-ui.utils';

const TOOLS = { displays: () => ({}), buildEmbed: () => undefined, todoTools: [], hiddenTools: [], subagentTools: [] };

describe('root files of console parts', () => {
  it('know what they are and for which version of the host', () => {
    const options = { key: 'sample', displayName: () => 'Sample', contributes: [toolCallUi(TOOLS)] };
    const contributor = defineAgenstraContributorUi(options);

    expect(contributor).toMatchObject({ key: 'sample', apiVersion: AGENSTRA_UI_API_VERSIONS[0] });
    expect(listContributions(contributor, toolCallUi)).toEqual([TOOLS]);
    expect(defineAgenstraAreaUi({ key: 'area', displayName: () => 'Area' }).key).toBe('area');
  });
});
