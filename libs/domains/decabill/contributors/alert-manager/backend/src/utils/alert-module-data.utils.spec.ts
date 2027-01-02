import { alertModuleContext, withDatasetTimeout } from './alert-module-data.utils';

describe('data of other add-ons', () => {
  it('is asked for the service and its add-on', () => {
    const context = {
      subscription: { id: 's' },
      item: { id: 'i', hostname: 'web', providerReference: null, configSnapshot: { provider: 'hetzner' } },
    };

    expect(
      alertModuleContext(
        context as never,
        { addonId: 'a', addon: { key: 'example' }, configSnapshot: { x: 1 } } as never,
      ),
    ).toEqual({
      subscriptionId: 's',
      subscriptionItemId: 'i',
      addonId: 'a',
      addonKey: 'example',
      provider: 'hetzner',
      providerReference: undefined,
      configSnapshot: { x: 1 },
      hostname: 'web',
    });
  });

  it('is given up after 20 seconds', async () => {
    jest.useFakeTimers();

    try {
      const result = expect(withDatasetTimeout(new Promise(() => undefined))).rejects.toThrow('Timed out');

      await jest.advanceTimersByTimeAsync(20_000);
      await result;
      await expect(withDatasetTimeout(Promise.resolve(1))).resolves.toBe(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
