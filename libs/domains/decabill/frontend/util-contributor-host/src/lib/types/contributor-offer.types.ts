import type { EnvironmentInjector, InputSignal, ProviderToken, Type } from '@angular/core';
import type { ConsoleOffer } from '@forepath/shared/shared/util-contributor-contract';

/** A dialog for others. It is open while it has a context. */
export type OfferedDialog<Context> = Type<{ readonly context: InputSignal<Context | null> }>;

/** Something a contributor offers to others. Exactly one of both loaders is set. */
export interface ContributorOfferUi {
  readonly offer: string;
  /** Finds the service in the state of the contributor. */
  readonly service?: () => Promise<ProviderToken<unknown>>;
  /** An `OfferedDialog`; its context is the one of the offer. */
  readonly dialog?: () => Promise<Type<unknown>>;
}

export interface LoadedDialog<Context> {
  component: OfferedDialog<Context>;
  environmentInjector: EnvironmentInjector;
}

/** What other contributors offer. Nothing is loaded before somebody asks; `null` when nobody offers it. */
export interface ContributorOffersApi {
  find<T>(offer: ConsoleOffer<T>): Promise<T | null>;
  findDialog<Context>(offer: ConsoleOffer<Context>): Promise<LoadedDialog<Context> | null>;
}
