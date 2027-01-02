import {
  createEnvironmentInjector,
  type EnvironmentProviders,
  EnvironmentInjector,
  inject,
  Injectable,
  type Provider,
  type ProviderToken,
} from '@angular/core';

import type { ContributorState, ContributorUi } from '../types/contributor-ui.types';

type StatefulUi = Pick<ContributorUi<never>, 'key' | 'state'>;

interface LoadedState {
  injector: EnvironmentInjector;
  tokens: ProviderToken<unknown>[];
}

/** What a provider list makes injectable. Bundles such as `provideState` have nothing to inject. */
function tokensOf(providers: ContributorState | Provider): ProviderToken<unknown>[] {
  return ([providers].flat(Infinity) as (Provider | EnvironmentProviders)[]).flatMap((provider) => {
    if (typeof provider === 'function') return [provider as ProviderToken<unknown>];

    return 'provide' in provider ? [provider.provide as ProviderToken<unknown>] : [];
  });
}

/**
 * Loads the state of contributors when the first page or tab of them opens, and keeps it until the console closes.
 * Every state exists once: if each page created its own, every effect would run once per page.
 */
@Injectable()
export class ContributorInjectorsService {
  private readonly parent = inject(EnvironmentInjector);
  private readonly states = new Map<string, Promise<LoadedState>>();

  /** The injector for components of a contributor. */
  async load(ui: StatefulUi): Promise<EnvironmentInjector> {
    return (await this.loadState(ui)).injector;
  }

  /** The same facades and services as {@link load}, as providers of a route. */
  async loadProviders(ui: StatefulUi): Promise<Provider[]> {
    const { injector, tokens } = await this.loadState(ui);

    return tokens.map((token) => ({ provide: token, useFactory: () => injector.get(token) }));
  }

  /** A failed load is tried again the next time. */
  private loadState(ui: StatefulUi): Promise<LoadedState> {
    const known = this.states.get(ui.key);

    if (known) return known;

    const loading = this.createState(ui);

    this.states.set(ui.key, loading);
    loading.catch(() => this.states.delete(ui.key));

    return loading;
  }

  private async createState({ key, state }: StatefulUi): Promise<LoadedState> {
    const providers = state ? await state() : [];

    return {
      injector: createEnvironmentInjector([...providers], this.parent, `contributor ${key}`),
      tokens: tokensOf(providers),
    };
  }
}
