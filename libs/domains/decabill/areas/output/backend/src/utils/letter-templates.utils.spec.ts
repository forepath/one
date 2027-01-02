import { readLetterCoverTemplate } from './letter-templates.utils';

describe('readLetterCoverTemplate', () => {
  it('finds the page with the address', () => {
    expect(readLetterCoverTemplate()).toContain('{{#each recipientLines}}');
  });
});
