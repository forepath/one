import {
  clearInterconnectUseReleases,
  registerInterconnectUseRelease,
  releaseInterconnectUses,
} from './interconnect-use-release.utils';

describe('interconnect use releases', () => {
  afterEach(() => clearInterconnectUseReleases());

  it('asks every module once and survives failures', async () => {
    const failing = jest.fn().mockRejectedValue(new Error('server is gone'));
    const other = jest.fn().mockResolvedValue(undefined);

    registerInterconnectUseRelease('container-manager', jest.fn());
    registerInterconnectUseRelease('container-manager', failing);
    registerInterconnectUseRelease('other', other);

    await expect(releaseInterconnectUses('item-1')).resolves.toBeUndefined();
    expect(failing).toHaveBeenCalledWith('item-1');
    expect(other).toHaveBeenCalledTimes(1);
  });
});
