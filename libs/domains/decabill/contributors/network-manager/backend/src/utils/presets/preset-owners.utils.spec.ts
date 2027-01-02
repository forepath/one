import { assertSameOwner, changedMeanwhile, requireUser, uniqueName } from './preset-owners.utils';

describe('owners of presets', () => {
  const target = { ownerUserId: 'user-1' } as never;

  it('never bring a preset to the server of another customer', () => {
    expect(() => assertSameOwner({ userId: 'user-2' } as never, target)).toThrow('belongs to another customer');
    expect(() => assertSameOwner({ userId: 'user-1' } as never, target)).not.toThrow();
    expect(() => assertSameOwner({ userId: null } as never, target)).not.toThrow();
  });

  it('need a signed-in customer', () => {
    expect(requireUser({ userId: 'user-1' })).toBe('user-1');
    expect(() => requireUser({ asAdmin: true })).toThrow('User not authenticated');
  });

  it('explain a name that exists, and pass other errors on', async () => {
    await expect(uniqueName(() => Promise.reject({ code: '23505' }))).rejects.toMatchObject({
      response: { code: 'NETWORK_PRESET_NAME_EXISTS' },
    });
    await expect(uniqueName(() => Promise.reject(new Error('no connection')))).rejects.toThrow('no connection');
    await expect(uniqueName(async () => 'saved')).resolves.toBe('saved');
  });

  it('ask to load a changed preset again', () => {
    expect(changedMeanwhile().getStatus()).toBe(409);
  });
});
