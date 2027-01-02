import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';
import type { Type } from '@nestjs/common';

import type { Registration } from './registration.types';

/** What a contribution type can use while it registers something. */
export interface ContributionHost {
  /** Who brings the contribution. */
  readonly registration: Registration;
  /** A service of the application. */
  get<T>(token: Type<T> | string | symbol): T;
}

/** Something one registration adds to the application: a provider, a chart, a tab. */
export interface Contribution<T = unknown> {
  readonly type: string;
  /** A class is created with injection first, everything else is used as it is. */
  readonly value: T | Type<T>;
}

export interface ContributionTypeOptions<T> {
  /** Name with the application in front, for example `decabill.dns-provider`. */
  readonly id: string;
  /** Returns what is wrong with a contribution, or nothing. */
  readonly validate?: (value: T, registration: Registration) => string | null | undefined;
}

export interface ContributionType<T> extends ContributionTypeOptions<T> {
  /** Declares a contribution of this type. */
  (value: T | Type<T>): Contribution<T>;
}

/** A kind of thing that contributors can add. What happens with it is up to each application. */
export function defineContributionType<T>(options: ContributionTypeOptions<T>): ContributionType<T> {
  const declare = (value: T | Type<T>): Contribution<T> => ({ type: options.id, value });

  return Object.assign(declare, options);
}

/** What an application does with the contributions of one type. */
export interface ContributionHandler<T = unknown> {
  readonly type: ContributionType<T>;
  readonly register: (host: ContributionHost, value: T) => void;
  /** Settings that follow from a contribution, such as the login data of a provider. */
  readonly settings?: (value: T, registration: Registration) => readonly SettingDefinition[];
}

/** Contribution handlers of any value, as they are kept in lists. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- values differ per type; `accept` checks them
export type AnyContributionHandler = ContributionHandler<any>;

/** The application takes contributions of this type: `accept(cloudProvider, registerCloudProvider)`. */
export function accept<T>(
  type: ContributionType<T>,
  register: ContributionHandler<T>['register'],
  options: Pick<ContributionHandler<T>, 'settings'> = {},
): ContributionHandler<T> {
  return { ...options, type, register };
}
