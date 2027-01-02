import { createQueuesRoutes } from './queues.area-ui';

describe('createQueuesRoutes', () => {
  it('protects both pages with the guards of the application', async () => {
    const guard = () => true;
    const [route] = createQueuesRoutes([guard]);

    expect(route).toMatchObject({ path: 'queues', canActivate: [guard] });
    expect(route.children?.map(({ path }) => path)).toEqual(['', ':queue']);

    for (const child of route.children ?? []) await expect(child.loadComponent?.()).resolves.toBeDefined();
  });
});
