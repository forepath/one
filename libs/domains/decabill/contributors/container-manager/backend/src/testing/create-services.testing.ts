import 'reflect-metadata';

type Service<T> = new (...args: never[]) => T;

/**
 * Services as Nest connects them, each once. Everything in `fakes` replaces the real one. Repositories and APIs of the
 * host without a fake are missing.
 */
export function createServices(fakes: ReadonlyArray<readonly [unknown, unknown]>): <T>(service: Service<T>) => T {
  const made = new Map<unknown, unknown>(fakes);
  const create = (token: unknown): unknown => {
    if (made.has(token)) return made.get(token);

    if (typeof token !== 'function' || !/(Service|Job|Addon|Summary|Datasets|Navigation|Provider)$/.test(token.name)) {
      return undefined;
    }

    const types = (Reflect.getMetadata('design:paramtypes', token) ?? []) as unknown[];
    const named = (Reflect.getMetadata('self:paramtypes', token) ?? []) as Array<{ index: number; param: unknown }>;
    const args = types.map((type, index) => create(named.find((entry) => entry.index === index)?.param ?? type));
    const service: unknown = new (token as unknown as Service<unknown>)(...(args as never[]));

    made.set(token, service);

    return service;
  };

  return <T>(service: Service<T>): T => create(service) as T;
}
