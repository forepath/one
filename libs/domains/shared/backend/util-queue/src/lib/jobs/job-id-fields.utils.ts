import type { AnyJobDefinition } from './job-definition';

/** For tests: payload fields that can be read in the id of a job although the job does not name them as visible. */
export function findHiddenFieldsInId({ id, visible = [] }: Pick<AnyJobDefinition, 'id' | 'visible'>): string[] {
  const read = new Set<string>();
  const marker = (field: string) => `value-of-${field}`;
  const payload = new Proxy({}, { get: (_target, field) => (read.add(String(field)), marker(String(field))) });
  const parts = (id?.(payload) ?? []).map(String);

  return [...read].filter(
    (field) => field !== 'tenantId' && !visible.includes(field) && parts.some((part) => part.includes(marker(field))),
  );
}
