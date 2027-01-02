import { restrictToVisible } from './visible-jobs.utils';

describe('restrictToVisible', () => {
  it('shows nothing without a permission', () => {
    const where = { where: jest.fn(), orWhere: jest.fn() };

    restrictToVisible(where as never, { kinds: [], sendDocumentTypes: [], ownScopeDocumentTypes: [], letters: true });

    expect(where.where).toHaveBeenCalledWith('1 = 0');
    expect(where.orWhere).not.toHaveBeenCalled();
  });
});
