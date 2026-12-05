import {
  FRONTEND_ROUTE_GROUPS,
  getMarkedOtelRouteGroup,
  markOtelRouteGroup,
  resolveOtelRouteGroup,
} from './otel-route-group';

describe('otel-route-group', () => {
  it('prefers an explicit mark', () => {
    const res = {};

    markOtelRouteGroup(res, 'ssr');

    expect(getMarkedOtelRouteGroup(res)).toBe('ssr');
    expect(resolveOtelRouteGroup(res, '/anything', 200)).toBe('ssr');
  });

  it('falls back to a fixed group set, never raw paths', () => {
    expect(resolveOtelRouteGroup({}, '/config', 200)).toBe('runtime_config');
    expect(resolveOtelRouteGroup({}, '/main-ABC.js', 200)).toBe('static');
    expect(resolveOtelRouteGroup({}, '/main-ABC.js', 304)).toBe('static');
    expect(resolveOtelRouteGroup({}, '/de/pricing', 302)).toBe('other');
    expect(resolveOtelRouteGroup({}, '/missing', 404)).toBe('other');
    expect(resolveOtelRouteGroup({}, '/boom', 500)).toBe('other');
    expect(FRONTEND_ROUTE_GROUPS).toEqual(['static', 'runtime_config', 'ssr', 'index', 'other']);
  });
});
