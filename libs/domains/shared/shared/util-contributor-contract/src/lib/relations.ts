import type { RegistrationKind } from './registration-key';
import { type ApiToken, readApiToken } from './tokens';

/** Another area or contributor by key, or by its interface. The interface also says which version is needed. */
export interface Relation {
  key: string;
  /** Version of the interface that the code was written for. */
  version?: number;
  /** Further condition of the application, for example that both are active on the same service. */
  condition?: string;
}

export type RelationInput = string | Relation;

/** What the order and the checks need to know. The full registrations of backend and console both fit. */
export interface RelatedRegistration {
  key: string;
  kind: RegistrationKind;
  requires?: readonly RelationInput[];
  optional?: readonly RelationInput[];
  /** Interfaces it offers. */
  provides?: readonly { readonly token: ApiToken<unknown> }[];
}

export interface RegistrationProblem {
  key: string;
  message: string;
}

export interface OrderedRegistrations<T> {
  /** What can be started, everything after what it needs. */
  ordered: T[];
  /** What cannot be started, with the reason. Whoever needs one of them is left out too. */
  problems: RegistrationProblem[];
}

export function toRelation(input: RelationInput): Relation {
  if (typeof input !== 'string') return input;

  const api = readApiToken(input);

  return api ? { key: api.key, version: api.version } : { key: input };
}

const versionsOf = (registration: RelatedRegistration): number[] =>
  (registration.provides ?? []).flatMap(({ token }) => {
    const api = readApiToken(token);

    return api?.key === registration.key ? [api.version] : [];
  });

function versionProblem(relation: Relation, target: RelatedRegistration): string | null {
  const offered = versionsOf(target);

  return relation.version === undefined || offered.includes(relation.version)
    ? null
    : `needs version ${relation.version} of "${relation.key}", which offers ${offered.join(', ') || 'no interface'}`;
}

/** Follows the relations from `start` and returns the way back to it, if there is one. */
function findCircle(start: string, next: (key: string) => string[]): string[] | null {
  const visited = new Set<string>();
  const walk = (key: string, path: string[]): string[] | null => {
    for (const target of next(key)) {
      if (target === start) return [...path, target];

      if (visited.has(target)) continue;

      visited.add(target);
      const circle = walk(target, [...path, target]);

      if (circle) return circle;
    }

    return null;
  };

  return walk(start, [start]);
}

/**
 * Puts registrations into the order in which they can start: first what others need, else in the given order. An
 * optional relation only changes the order and never stops anything, unless the other one offers the wrong version. Two
 * may know each other as optional. Requiring each other is a mistake.
 */
export function orderRegistrations<T extends RelatedRegistration>(
  registrations: readonly T[],
): OrderedRegistrations<T> {
  const problems: RegistrationProblem[] = [];
  const usable = new Map<string, T>();

  for (const registration of registrations) {
    if (usable.has(registration.key)) {
      problems.push({ key: registration.key, message: 'is registered twice, the second one is ignored' });
    } else usable.set(registration.key, registration);
  }

  const drop = (key: string, message: string): void => {
    usable.delete(key);
    problems.push({ key, message });
  };
  const required = (key: string): Relation[] => (usable.get(key)?.requires ?? []).map(toRelation);
  const optional = (key: string): Relation[] => (usable.get(key)?.optional ?? []).map(toRelation);
  const present = (relations: Relation[]): string[] =>
    relations.map(({ key }) => key).filter((target) => usable.has(target));

  for (const key of [...usable.keys()]) {
    const circle = findCircle(key, (current) => present(required(current)));

    if (circle) drop(key, `is part of a circle: ${circle.join(' → ')}`);
  }

  for (let isChanged = true; isChanged; ) {
    isChanged = false;

    for (const key of [...usable.keys()]) {
      const reason = [
        ...required(key).map((relation) => ({ relation, isRequired: true })),
        ...optional(key).map((relation) => ({ relation, isRequired: false })),
      ]
        .map(({ relation, isRequired }) => {
          const target = usable.get(relation.key);

          if (!target) return isRequired ? `needs "${relation.key}", which is missing` : null;

          return versionProblem(relation, target);
        })
        .find((message) => message !== null);

      if (reason) {
        drop(key, reason);
        isChanged = true;
      }
    }
  }

  const ordered = new Set<T>();
  const visited = new Set<string>();
  /** An optional one goes first as well, unless it needs this one itself. */
  const needs = (key: string, target: string): boolean =>
    present(required(key)).some((next) => next === target || needs(next, target));
  const add = (key: string): void => {
    const registration = usable.get(key);

    if (!registration || visited.has(key)) return;

    visited.add(key);
    present(required(key)).forEach(add);
    present(optional(key))
      .filter((target) => !needs(target, key))
      .forEach(add);
    ordered.add(registration);
  };

  for (const key of usable.keys()) add(key);

  return { ordered: [...ordered], problems };
}
