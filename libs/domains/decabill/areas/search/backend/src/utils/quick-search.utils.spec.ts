import { QUICK_SEARCH_MAX_LENGTH } from '@decabill/search-api';
import { UserRole } from '@forepath/shared/backend/util-access';

import { literalLikePattern, maySearch, normalizeQuickSearchQuery, quickSearchWords } from './quick-search.utils';

describe('quick search utils', () => {
  it('refuses texts that are no usable query', () => {
    for (const raw of [undefined, null, '', ' a ', ['ab', 'cd'], { q: 'ab' }]) {
      expect(normalizeQuickSearchQuery(raw)).toBeNull();
    }
  });

  it('cleans and caps the query', () => {
    expect(normalizeQuickSearchQuery('  web \n\t shop\u0000 ')).toBe('web shop');
    expect(normalizeQuickSearchQuery('x'.repeat(5000))).toHaveLength(QUICK_SEARCH_MAX_LENGTH);
    expect(quickSearchWords('a b a c d e f g h')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('takes wildcards literally', () => {
    expect(literalLikePattern('100%_\\')).toBe('%100\\%\\_\\\\%');
    expect(literalLikePattern('%', 'start')).toBe('\\%%');
  });

  describe('maySearch', () => {
    const user = (userRole: UserRole, extra = {}) => ({ userId: 'u-1', userRole, isApiKeyAuth: false, ...extra });
    const own = { area: 'customer', scopes: ['invoices:read'] } as const;
    const all = { area: 'admin', scopes: ['invoices:admin'] } as const;
    const hr = { area: 'admin', scopes: ['employee_profile:admin'], adminOnly: true } as const;

    it.each([
      [UserRole.USER, true, false, false],
      [UserRole.MANAGER, true, true, false],
      [UserRole.ADMIN, true, true, true],
    ])('role %s: own %s, administration %s, admins only %s', (role, ownRecords, administration, adminsOnly) => {
      expect(maySearch(user(role), own)).toBe(ownRecords);
      expect(maySearch(user(role), all)).toBe(administration);
      expect(maySearch(user(role), hr)).toBe(adminsOnly);
    });

    it('needs the scope of the list route for access tokens', () => {
      const token = user(UserRole.ADMIN, { amr: ['pat'], scopes: ['invoices:read'] });

      expect(maySearch(token, own)).toBe(true);
      expect(maySearch(token, { ...own, scopes: ['offers:read'] })).toBe(false);
      expect(maySearch(token, all)).toBe(false);
      expect(maySearch(user(UserRole.ADMIN, { amr: ['pat'] }), own)).toBe(false);
    });

    it('offers nobody without an account or role anything; the static credential has no own records', () => {
      expect(maySearch({ isApiKeyAuth: false }, own)).toBe(false);
      expect(maySearch({ isApiKeyAuth: false }, all)).toBe(false);
      expect(maySearch({ isApiKeyAuth: true }, own)).toBe(false);
      expect(maySearch({ isApiKeyAuth: true }, all)).toBe(true);
    });
  });
});
