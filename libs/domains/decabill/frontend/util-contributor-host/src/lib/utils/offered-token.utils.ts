import { InjectionToken } from '@angular/core';
import type { ConsoleOffer } from '@forepath/shared/shared/util-contributor-contract';

const tokens = new Map<string, InjectionToken<unknown>>();

/**
 * Service that an area provides as long as the console is open: `inject(offeredToken(OWN_CUSTOMER))`. The `api` library
 * of the area names the offer, because it may not contain anything of Angular.
 */
export function offeredToken<T>(offer: ConsoleOffer<T>): InjectionToken<T> {
  const token = tokens.get(offer) ?? new InjectionToken<unknown>(offer);

  tokens.set(offer, token);

  return token as InjectionToken<T>;
}
