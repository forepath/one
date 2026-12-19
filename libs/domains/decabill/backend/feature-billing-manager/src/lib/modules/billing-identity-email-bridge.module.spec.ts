import { resolveAccountOutputLanguage } from './billing-identity-email-bridge.module';

describe('resolveAccountOutputLanguage', () => {
  it('returns the first profile language (employee before customer)', async () => {
    const query = jest.fn().mockResolvedValue([{ language: 'de' }]);

    await expect(resolveAccountOutputLanguage({ query }, 'u1')).resolves.toBe('de');
    expect(query.mock.calls[0][1]).toEqual(['u1']);
    expect(query.mock.calls[0][0]).toContain('ORDER BY priority');
  });

  it('returns null without user, without profile language and on errors', async () => {
    await expect(resolveAccountOutputLanguage({ query: jest.fn() }, undefined)).resolves.toBeNull();
    await expect(resolveAccountOutputLanguage({ query: jest.fn().mockResolvedValue([]) }, 'u1')).resolves.toBeNull();
    await expect(
      resolveAccountOutputLanguage({ query: jest.fn().mockRejectedValue(new Error('x')) }, 'u1'),
    ).resolves.toBeNull();
  });
});
