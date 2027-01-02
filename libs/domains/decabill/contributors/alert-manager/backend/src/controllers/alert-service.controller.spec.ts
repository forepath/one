import { CUSTOMER_REQUEST, routesOf } from '../testing/alert-routes.testing';

import { AlertServiceController } from './alert-service.controller';

const ACTOR = { userId: 'alice', actorUserId: 'alice' };

describe('AlertServiceController', () => {
  const overviews = { overview: jest.fn(), datasetsOf: jest.fn(), thresholds: jest.fn() };
  const rules = { create: jest.fn(), update: jest.fn(), remove: jest.fn(), setEnabled: jest.fn(), mute: jest.fn() };
  const controller = new AlertServiceController(overviews as never, rules as never);
  const body = { name: 'x' } as never;

  it('passes every request on as the signed-in customer', async () => {
    await controller.overview('sub', 'item', CUSTOMER_REQUEST);
    await controller.datasets('sub', 'item', CUSTOMER_REQUEST);
    await controller.thresholds('sub', 'item', CUSTOMER_REQUEST);
    await controller.createRule('sub', 'item', body, CUSTOMER_REQUEST);
    await controller.updateRule('sub', 'item', 'rule', body, CUSTOMER_REQUEST);
    await controller.removeRule('sub', 'item', 'rule', CUSTOMER_REQUEST);
    await controller.setRuleEnabled('sub', 'item', 'rule', { enabled: false }, CUSTOMER_REQUEST);
    await controller.muteRule('sub', 'item', 'rule', { minutes: 60 }, CUSTOMER_REQUEST);

    expect(overviews.overview).toHaveBeenCalledWith('sub', 'item', ACTOR);
    expect(overviews.datasetsOf).toHaveBeenCalledWith('sub', 'item', ACTOR);
    expect(overviews.thresholds).toHaveBeenCalledWith('sub', 'item', ACTOR);
    expect(rules.create).toHaveBeenCalledWith('sub', 'item', body, ACTOR);
    expect(rules.update).toHaveBeenCalledWith('sub', 'item', 'rule', body, ACTOR);
    expect(rules.remove).toHaveBeenCalledWith('sub', 'item', 'rule', ACTOR);
    expect(rules.setEnabled).toHaveBeenCalledWith('sub', 'item', 'rule', false, ACTOR);
    expect(rules.mute).toHaveBeenCalledWith('sub', 'item', 'rule', 60, ACTOR);
  });

  it('needs the permission on every route and limits changes', () => {
    const reading = new Set(['overview', 'datasets', 'thresholds']);

    for (const { name, scopes, limit } of routesOf(AlertServiceController)) {
      const reads = reading.has(name);

      expect([name, scopes, limit]).toEqual([name, [reads ? 'alerts:read' : 'alerts:write'], reads ? undefined : 30]);
    }
  });
});
