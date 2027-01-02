import { Injectable, InjectionToken, provideEnvironmentInitializer } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ContributorInjectorsService } from './contributor-injectors.service';

@Injectable()
class Facade {}

const LIMIT = new InjectionToken<number>('LIMIT');

describe('ContributorInjectorsService', () => {
  const started = jest.fn();
  const state = jest.fn();
  const ui = { key: 'antivirus', state };
  let injectors: ContributorInjectorsService;

  beforeEach(() => {
    jest.clearAllMocks();
    state.mockResolvedValue([Facade, [{ provide: LIMIT, useValue: 7 }], provideEnvironmentInitializer(started)]);
    TestBed.configureTestingModule({ providers: [ContributorInjectorsService] });
    injectors = TestBed.inject(ContributorInjectorsService);
  });

  it('loads a state once, for all pages and tabs', async () => {
    const [first, second] = await Promise.all([injectors.load(ui), injectors.load(ui)]);

    expect(first).toBe(second);
    expect(first.get(LIMIT)).toBe(7);
    expect(state).toHaveBeenCalledTimes(1);
    expect(started).toHaveBeenCalledTimes(1);
  });

  it('gives routes the same objects, without starting the effects again', async () => {
    const injector = await injectors.load(ui);
    const providers = (await injectors.loadProviders(ui)) as { provide: unknown; useFactory: () => unknown }[];

    expect(providers.map(({ provide }) => provide)).toEqual([Facade, LIMIT]);
    expect(providers[0].useFactory()).toBe(injector.get(Facade));
    expect(started).toHaveBeenCalledTimes(1);
  });

  it('works without a state', async () => {
    await expect(injectors.load({ key: 'aws' })).resolves.toBeDefined();
    await expect(injectors.loadProviders({ key: 'aws' })).resolves.toEqual([]);
  });

  it('tries again after a failed load', async () => {
    state.mockRejectedValueOnce(new Error('offline'));

    await expect(injectors.load(ui)).rejects.toThrow('offline');
    await expect(injectors.load(ui)).resolves.toBeDefined();
  });
});
