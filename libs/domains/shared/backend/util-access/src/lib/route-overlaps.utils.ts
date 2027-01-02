import type { RouteAccess } from './access.types';

/**
 * Routes that answer the same address, in the order in which they are registered. The first one wins, so this order is
 * part of the behaviour: `/agents/progress` has to come before `/agents/:id`.
 */
export function findRouteOverlaps(routes: readonly Pick<RouteAccess, 'route'>[]): string[] {
  const parsed = routes.map(({ route }) => {
    const [method, path] = route.split(' ');

    return { route, method, parts: path.split('/').slice(1) };
  });

  return parsed
    .flatMap((first, index) =>
      parsed
        .slice(index + 1)
        .filter((second) => methodsOverlap(first.method, second.method) && partsOverlap(first.parts, second.parts))
        .map((second) => `${first.route} before ${second.route}`),
    )
    .sort();
}

/** A route for GET also answers HEAD. */
function methodsOverlap(first: string, second: string): boolean {
  const both = [first, second];

  return first === second || both.includes('ALL') || (both.includes('GET') && both.includes('HEAD'));
}

/** `*path` stands for the rest of the address, at least for one part. */
function partsOverlap([first, ...firstRest]: string[], [second, ...secondRest]: string[]): boolean {
  if (first === undefined || second === undefined) return first === second;

  if (first.startsWith('*') || second.startsWith('*')) return true;

  return (first === second || first.startsWith(':') || second.startsWith(':')) && partsOverlap(firstRest, secondRest);
}
