import type { DynamicModule, InjectionToken, Type } from '@nestjs/common';
import {
  OPTIONAL_DEPS_METADATA,
  OPTIONAL_PROPERTY_DEPS_METADATA,
  PARAMTYPES_METADATA,
  PROPERTY_DEPS_METADATA,
  SELF_DECLARED_DEPS_METADATA,
} from '@nestjs/common/constants';
import { ApplicationConfig, GraphInspector, MetadataScanner, NestContainer } from '@nestjs/core';
import type { InstanceWrapper } from '@nestjs/core/injector/instance-wrapper';
import type { Module } from '@nestjs/core/injector/module';
import { DependenciesScanner } from '@nestjs/core/scanner';

interface Dependency {
  token: unknown;
  optional: boolean;
}

/** Everything that Nest would look for and not find at the start. Creates nothing, so it needs no database. */
export async function findMissingInjections(
  application: DynamicModule,
): Promise<{ checked: number; missing: string[] }> {
  const config = new ApplicationConfig();
  const container = new NestContainer(config);

  await new DependenciesScanner(container, new MetadataScanner(), new GraphInspector(container), config).scan(
    application as unknown as Type<unknown>,
  );

  const missing = new Set<string>();
  let checked = 0;

  for (const module of container.getModules().values()) {
    for (const wrapper of wrappersOf(module)) {
      for (const { token, optional } of dependenciesOf(wrapper)) {
        checked++;

        if (!optional && !isVisible(module, unwrap(token))) {
          missing.add(`${module.metatype.name}: ${nameOf(wrapper.token)} needs ${nameOf(unwrap(token))}`);
        }
      }
    }
  }

  return { checked, missing: [...missing].sort() };
}

const wrappersOf = (module: Module): InstanceWrapper[] => [
  ...module.providers.values(),
  ...module.controllers.values(),
  ...module.injectables.values(),
];

function dependenciesOf({ inject, metatype, isNotMetatype }: InstanceWrapper): Dependency[] {
  if (inject) {
    return inject.map((entry) =>
      typeof entry === 'object' && entry !== null && 'token' in entry
        ? { token: entry.token, optional: entry.optional }
        : { token: entry, optional: false },
    );
  }

  if (typeof metatype !== 'function' || isNotMetatype) return [];

  const read = <T>(key: string): readonly T[] => Reflect.getMetadata(key, metatype) ?? [];
  const types = [...read<unknown>(PARAMTYPES_METADATA)];

  for (const { index, param } of read<{ index: number; param: unknown }>(SELF_DECLARED_DEPS_METADATA)) {
    types[index] = param;
  }

  const optionalIndexes = read<number>(OPTIONAL_DEPS_METADATA);
  const optionalKeys = read<string>(OPTIONAL_PROPERTY_DEPS_METADATA);

  return [
    ...types.map((token, index) => ({ token, optional: optionalIndexes.includes(index) })),
    ...read<{ key: string; type: unknown }>(PROPERTY_DEPS_METADATA).map(({ key, type }) => ({
      token: type,
      optional: optionalKeys.includes(key),
    })),
  ];
}

const isVisible = (module: Module, token: unknown): boolean =>
  token !== undefined &&
  (module.providers.has(token as InjectionToken) ||
    module.injectables.has(token as InjectionToken) ||
    [...module.imports].some((imported) => isExported(imported, token as InjectionToken)));

function isExported(module: Module, token: InjectionToken, seen = new Set<Module>()): boolean {
  if (seen.has(module)) return false;

  seen.add(module);

  return (
    (module.exports.has(token) && module.providers.has(token)) ||
    [...module.imports].some((next) => module.exports.has(next.metatype) && isExported(next, token, seen))
  );
}

const unwrap = (token: unknown): unknown =>
  typeof token === 'object' && token !== null && 'forwardRef' in token
    ? (token as { forwardRef(): unknown }).forwardRef()
    : token;
const nameOf = (token: unknown): string => (typeof token === 'function' ? token.name : String(token));
