import { AdminFileVerifyVerdict } from '@decabill/files-api';

import { describeVerifyVerdict, VERIFY_VERDICT_VARIANTS } from './verify-verdict.labels';

describe('describeVerifyVerdict', () => {
  it('has a text and a color for every verdict', () => {
    const verdicts = Object.values(AdminFileVerifyVerdict);

    expect(new Set(verdicts.map(describeVerifyVerdict)).size).toBe(verdicts.length);
    expect(verdicts.map((verdict) => VERIFY_VERDICT_VARIANTS[verdict])).toEqual([
      'success',
      'danger',
      'warning',
      'info',
    ]);
  });
});
