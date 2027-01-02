import type { ApiToken, RegistrationKind, RelationInput } from '@forepath/shared/shared/util-contributor-contract';
import type { LiveDefinition } from '@forepath/shared/backend/util-live';
import type { JobDefinition, QueueDefinition } from '@forepath/shared/backend/util-queue';
import type { SettingDefinition, Settings } from '@forepath/shared/backend/util-settings-overrides';
import type { DynamicModule, Provider, Type } from '@nestjs/common';
import type { MigrationInterface } from 'typeorm';

import type { Contribution } from './contribution-type';
import type { EventDefinition } from './contributor-event';
import type { ContributorJob } from './contributor-job';
import type { ListenDefinition } from './event-listener';

/** What areas and contributors can bring in every application. */
export interface RegistrationParts {
  /** Who it cannot work without. */
  readonly requires?: readonly RelationInput[];
  /** Who it works better with. Their interfaces are `null` when they are missing. */
  readonly optional?: readonly RelationInput[];
  /** Interfaces for others, see {@link provideApi}. Nothing else of it can be injected elsewhere. */
  readonly provides?: readonly ProvidedApi[];

  /** From `defineSettings`, or plain definitions for the settings page. */
  readonly settings?: Settings | readonly SettingDefinition[];
  /** Permissions for access tokens, from `defineScopes`. */
  readonly scopes?: readonly string[];
  /** What can happen in it, with webhooks, messages and emails that follow. */
  readonly events?: readonly EventDefinition[];
  /** Events of others that it reacts to. An event that nobody sends does no harm. */
  readonly listens?: readonly ListenDefinition[];
  readonly entities?: readonly Type<unknown>[];
  readonly migrations?: readonly Type<MigrationInterface>[];
  /** Queues of its own. Most jobs fit into a queue of the application. */
  readonly queues?: readonly QueueDefinition[];
  /** Jobs of the application's queues and of its own. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- payloads differ per job; the definition is typed
  readonly queueJobs?: readonly JobDefinition<any, any>[];
  /** Repeating work that the application starts, one run after the other. */
  readonly jobs?: readonly ContributorJob[];
  readonly live?: readonly LiveDefinition[];
  readonly controllers?: readonly Type<unknown>[];
  readonly providers?: readonly Provider[];
  readonly imports?: NonNullable<DynamicModule['imports']>;
  /** Its part of the API description. */
  readonly openapi?: Record<string, unknown>;
  /** What it adds to the application, built with the contribution types. */
  readonly contributes?: readonly Contribution[];
}

export interface AreaOptions extends RegistrationParts {
  readonly key: string;
}

export interface ContributorOptions<Family extends string = string> extends RegistrationParts {
  readonly key: string;
  /** Kind of contributor. It is stored with job runs and is part of routes, so it never changes. */
  readonly family?: Family;
  readonly displayName: string;
  /** Version of the host API that it was written for. */
  readonly apiVersion: number;
}

export interface ProvidedApi<T = unknown> {
  readonly token: ApiToken<T>;
  readonly implementation: Type<T>;
}

/** An area or a contributor as the loader sees it. */
export interface Registration extends RegistrationParts {
  /** Marks the format. Packages have their own copy of this library, so classes cannot be compared. */
  readonly registration: 1;
  readonly kind: RegistrationKind;
  readonly key: string;
  readonly displayName: string;
  readonly family: string | null;
  readonly apiVersion: number | null;
}

/** Makes an interface available to others: `provides: [provideApi(DNS_API, DnsApiService)]`. */
export function provideApi<T>(token: ApiToken<T>, implementation: Type<T>): ProvidedApi<T> {
  return { token, implementation };
}

export function isRegistration(value: unknown): value is Registration {
  const candidate = value as Partial<Registration> | null;

  return (
    typeof candidate === 'object' &&
    candidate?.registration === 1 &&
    typeof candidate.key === 'string' &&
    (candidate.kind === 'area' || candidate.kind === 'contributor')
  );
}
