import { CUSTOMER_REQUEST, routesOf } from '../testing/alert-routes.testing';

import { AlertsController } from './alerts.controller';

const ACTOR = { userId: 'alice', actorUserId: 'alice' };
const SENDING = new Set(['createChannel', 'updateChannel', 'requestChannelCode', 'testChannel']);

describe('AlertsController', () => {
  const channels = {
    confirm: jest.fn(),
    create: jest.fn(),
    list: jest.fn(),
    remove: jest.fn(),
    requestCode: jest.fn(),
    rotateSecret: jest.fn(),
    setDefault: jest.fn(),
    test: jest.fn(),
    update: jest.fn(),
  };
  const incidents = {
    list: jest.fn(),
  };
  const presets = {
    assign: jest.fn(),
    confirmUpdate: jest.fn(),
    create: jest.fn(),
    detach: jest.fn(),
    get: jest.fn(),
    list: jest.fn(),
    listServices: jest.fn(),
    remove: jest.fn(),
    update: jest.fn(),
  };
  const controller = new AlertsController(channels as never, incidents as never, presets as never);
  const body = { name: 'x' };

  it('passes every request on as the signed-in customer', async () => {
    await controller.listServices(CUSTOMER_REQUEST);
    await controller.listIncidents({}, CUSTOMER_REQUEST);
    await controller.listChannels(CUSTOMER_REQUEST);
    await controller.createChannel(body as never, CUSTOMER_REQUEST);
    await controller.updateChannel('id', body as never, CUSTOMER_REQUEST);
    await controller.removeChannel('id', CUSTOMER_REQUEST);
    await controller.setDefaultChannel('id', CUSTOMER_REQUEST);
    await controller.requestChannelCode('id', CUSTOMER_REQUEST);
    await controller.confirmChannel('id', { code: 'AB12CD' }, CUSTOMER_REQUEST);
    await controller.rotateChannelSecret('id', CUSTOMER_REQUEST);
    await controller.testChannel('id', CUSTOMER_REQUEST);
    await controller.listPresets(CUSTOMER_REQUEST);
    await controller.createPreset(body as never, CUSTOMER_REQUEST);
    await controller.getPreset('id', CUSTOMER_REQUEST);
    await controller.updatePreset('id', body as never, CUSTOMER_REQUEST);
    await controller.removePreset('id', { keepRules: 'false' }, CUSTOMER_REQUEST);
    await controller.assignPreset('id', { itemIds: ['item'] }, CUSTOMER_REQUEST);
    await controller.confirmPresetUpdate('id', 'itemId', CUSTOMER_REQUEST);
    await controller.detachPreset('id', 'itemId', { keepRules: 'false' }, CUSTOMER_REQUEST);

    expect(presets.listServices).toHaveBeenCalledWith(ACTOR);
    expect(incidents.list).toHaveBeenCalledWith(ACTOR, {});
    expect(channels.list).toHaveBeenCalledWith(ACTOR);
    expect(channels.create).toHaveBeenCalledWith(body, ACTOR);
    expect(channels.update).toHaveBeenCalledWith('id', body, ACTOR);
    expect(channels.remove).toHaveBeenCalledWith('id', ACTOR);
    expect(channels.setDefault).toHaveBeenCalledWith('id', ACTOR);
    expect(channels.requestCode).toHaveBeenCalledWith('id', ACTOR);
    expect(channels.confirm).toHaveBeenCalledWith('id', 'AB12CD', ACTOR);
    expect(channels.rotateSecret).toHaveBeenCalledWith('id', ACTOR);
    expect(channels.test).toHaveBeenCalledWith('id', ACTOR);
    expect(presets.list).toHaveBeenCalledWith(ACTOR);
    expect(presets.create).toHaveBeenCalledWith(body, ACTOR);
    expect(presets.get).toHaveBeenCalledWith('id', ACTOR);
    expect(presets.update).toHaveBeenCalledWith('id', body, ACTOR);
    expect(presets.remove).toHaveBeenCalledWith('id', ACTOR, false);
    expect(presets.assign).toHaveBeenCalledWith('id', ['item'], ACTOR);
    expect(presets.confirmUpdate).toHaveBeenCalledWith('id', 'itemId', ACTOR);
    expect(presets.detach).toHaveBeenCalledWith('id', 'itemId', ACTOR, false);
  });

  it('keeps the rules of a preset unless asked otherwise', async () => {
    await controller.removePreset('id', {}, CUSTOMER_REQUEST);
    expect(presets.remove).toHaveBeenLastCalledWith('id', ACTOR, true);
  });

  it('needs the permission on every route, and limits what changes or sends something', () => {
    for (const { name, scopes, limit } of routesOf(AlertsController)) {
      const reads = /^(list|get)/.test(name);

      expect([name, scopes]).toEqual([name, [reads ? 'alerts:read' : 'alerts:write']]);
      // Creating and changing a channel looks up a name the customer entered and can send a code.
      expect([name, limit]).toEqual([name, reads ? undefined : SENDING.has(name) ? 6 : 30]);
    }
  });
});
