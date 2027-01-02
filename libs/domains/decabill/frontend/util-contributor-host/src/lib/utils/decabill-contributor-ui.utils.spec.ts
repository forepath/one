import { isContributorUi } from '@forepath/shared/frontend/util-contributor-ui';

import { DECABILL_UI_API_VERSIONS } from '../constants/host-api.constants';

import { defineDecabillAreaUi, defineDecabillContributorUi } from './decabill-contributor-ui.utils';

describe('root files of Decabill console parts', () => {
  const options = { key: 'sample', displayName: () => 'Sample' };

  it('carry their kind and the version they were built for', () => {
    const contributor = defineDecabillContributorUi(options);

    expect(isContributorUi(contributor)).toBe(true);
    expect(contributor).toMatchObject({ kind: 'contributor', apiVersion: DECABILL_UI_API_VERSIONS[0] });
    expect(defineDecabillAreaUi(options).kind).toBe('area');
  });
});
