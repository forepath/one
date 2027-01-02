import type { Type } from '@nestjs/common';
import { PARAMTYPES_METADATA, SELF_DECLARED_DEPS_METADATA } from '@nestjs/common/constants';

/** The methods of several services. */
export type Combined<T extends readonly object[]> = T extends readonly [
  infer First,
  ...infer Rest extends readonly object[],
]
  ? Pick<First, keyof First> & Combined<Rest>
  : unknown;

/**
 * Builds services as the platform does: constructor parameters by class or token, one instance per class. Values come
 * first; whatever is in `classes` is built when it is needed; everything else has to be optional.
 */
export function wire(
  classes: ReadonlyArray<Type<unknown>>,
  values: ReadonlyArray<readonly [token: unknown, value: unknown]>,
): <T>(type: Type<T>) => T {
  const known = new Map<unknown, unknown>(values);
  const build = <T>(type: Type<T>): T => {
    if (known.has(type)) return known.get(type) as T;

    const tokens = [...((Reflect.getMetadata(PARAMTYPES_METADATA, type) ?? []) as unknown[])];

    for (const { index, param } of (Reflect.getMetadata(SELF_DECLARED_DEPS_METADATA, type) ?? []) as Array<{
      index: number;
      param: unknown;
    }>) {
      tokens[index] = param;
    }

    const instance = new type(
      ...tokens.map((token) =>
        !known.has(token) && classes.includes(token as Type<unknown>)
          ? build(token as Type<unknown>)
          : known.get(token),
      ),
    );

    known.set(type, instance);

    return instance;
  };

  return build;
}

/** Several services under one name, as the specs see them. */
export function together<T extends readonly object[]>(...parts: T): Combined<T> {
  const owner = (key: string | symbol): object => parts.find((part) => key in part) ?? (parts[0] as object);

  return new Proxy(parts[0] as object, {
    get: (_, key) => {
      const part = owner(key);
      const value = Reflect.get(part, key) as unknown;

      return typeof value === 'function' && !('mock' in value) ? value.bind(part) : value;
    },
    set: (_, key, value) => Reflect.set(owner(key), key, value),
    has: (_, key) => key in owner(key),
  }) as Combined<T>;
}
