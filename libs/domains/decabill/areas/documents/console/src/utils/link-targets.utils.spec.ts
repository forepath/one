import { linkTargetParentId } from './link-targets.utils';

describe('linkTargetParentId', () => {
  const parent = { id: 'profile-1', primary: 'Example', userId: 'user-1' };

  it('takes the account of a customer for references and the record for everything else', () => {
    expect(linkTargetParentId('customer_reference', parent)).toBe('user-1');
    expect(linkTargetParentId('project_ticket', parent)).toBe('profile-1');
    expect(linkTargetParentId('project_ticket', null)).toBeNull();
  });
});
