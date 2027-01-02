import type { LiveDefinition } from '@forepath/shared/backend/util-live';
import type { AnyJobDefinition, QueueDefinition } from '@forepath/shared/backend/util-queue';
import type { SettingDefinition, Settings } from '@forepath/shared/backend/util-settings-overrides';
import type { RegistrationProblem } from '@forepath/shared/shared/util-contributor-contract';
import type { Type } from '@nestjs/common';
import type { MigrationInterface } from 'typeorm';

import type { ContributionType } from './contribution-type';
import type { ContributorApplication } from './contributor-application';
import type { EventDefinition } from './contributor-event';
import type { Registration } from './registration.types';

const isSettings = (settings: Settings | readonly SettingDefinition[]): settings is Settings =>
  !Array.isArray(settings);

type Handlers = Pick<ContributorApplication, 'accepts'>;

/** Its own settings and those that follow from its contributions. */
export function settingDefinitionsOf(registration: Registration, { accepts }: Handlers): readonly SettingDefinition[] {
  const { settings = [], contributes = [] } = registration;
  const fromContributions = contributes.flatMap(({ type, value }) =>
    typeof value === 'function'
      ? []
      : (accepts.find((handler) => handler.type.id === type)?.settings?.(value, registration) ?? []),
  );

  return [...fromContributions, ...(isSettings(settings) ? settings.definitions : settings)];
}

/** All areas and contributors that start, in the order of the application's list, and what they bring together. */
export class RegistrationSet {
  constructor(
    readonly registrations: readonly Registration[],
    private readonly application: Handlers,
    /** Packages from outside that do not start, with the reason. */
    readonly leftOut: readonly RegistrationProblem[] = [],
    /** In the order of the relations, for modules and migrations. What people see keeps the order of the list. */
    readonly startOrder: readonly Registration[] = registrations,
  ) {}

  get areas(): Registration[] {
    return this.registrations.filter(({ kind }) => kind === 'area');
  }

  get contributors(): Registration[] {
    return this.registrations.filter(({ kind }) => kind === 'contributor');
  }

  get(key: string): Registration | undefined {
    return this.registrations.find((registration) => registration.key === key);
  }

  get settings(): SettingDefinition[] {
    return this.registrations.flatMap((registration) => settingDefinitionsOf(registration, this.application));
  }

  get scopes(): string[] {
    return this.collect('scopes');
  }

  get events(): EventDefinition[] {
    return this.collect('events');
  }

  event(type: string): EventDefinition | undefined {
    return this.events.find((candidate) => candidate.type === type);
  }

  get entities(): Type<unknown>[] {
    return [...new Set(this.collect('entities'))];
  }

  /** In the order of the relations: a migration may point to a table of something that it needs. */
  get migrations(): Type<MigrationInterface>[] {
    return this.startOrder.flatMap(({ migrations = [] }) => [...migrations]);
  }

  get queues(): QueueDefinition[] {
    return this.collect('queues');
  }

  get queueJobs(): AnyJobDefinition[] {
    return this.collect('queueJobs');
  }

  get live(): LiveDefinition[] {
    return this.collect('live');
  }

  /** Contributions of one type that are plain data, with who brings them. Classes only exist after the start. */
  contributions<T>(type: ContributionType<T>): { registration: Registration; value: T }[] {
    return this.registrations.flatMap((registration) =>
      (registration.contributes ?? [])
        .filter(({ type: id, value }) => id === type.id && typeof value !== 'function')
        .map(({ value }) => ({ registration, value: value as T })),
    );
  }

  /** API descriptions by key. */
  get openapi(): Map<string, Record<string, unknown>> {
    return new Map(this.registrations.flatMap(({ key, openapi }) => (openapi ? [[key, openapi] as const] : [])));
  }

  private collect<K extends 'scopes' | 'events' | 'entities' | 'queues' | 'queueJobs' | 'live'>(
    part: K,
  ): NonNullable<Registration[K]>[number][] {
    return this.registrations.flatMap(
      (registration) => [...(registration[part] ?? [])] as NonNullable<Registration[K]>[number][],
    );
  }
}
