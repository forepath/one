import { ForbiddenException, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import type { Request } from 'express';

import { WebhookEndpointsController } from './webhook-endpoints.controller';

describe('WebhookEndpointsController rotate-secret', () => {
  const webhookEndpointService = { rotateSigningSecret: jest.fn() };
  const options = { assertAdmin: jest.fn() };
  let controller: WebhookEndpointsController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new WebhookEndpointsController(
      webhookEndpointService as never,
      {} as never,
      {} as never,
      options as never,
    );
  });

  it('is routed as POST :id/rotate-secret under the webhooks:admin scope', () => {
    const handler = WebhookEndpointsController.prototype.rotateSecret;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(':id/rotate-secret');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata('identity.require_scopes', WebhookEndpointsController)).toEqual(['webhooks:admin']);
  });

  it('checks admin access and passes the overlap to the service', async () => {
    webhookEndpointService.rotateSigningSecret.mockResolvedValue({ id: 'e1', signingSecret: 'new' });
    const req = {} as Request;
    const result = await controller.rotateSecret(req, 'e1', { overlapHours: 2 });

    expect(options.assertAdmin).toHaveBeenCalledWith(req);
    expect(webhookEndpointService.rotateSigningSecret).toHaveBeenCalledWith('e1', 2);
    expect(result.signingSecret).toBe('new');
  });

  it('uses the default overlap when no body is sent', async () => {
    webhookEndpointService.rotateSigningSecret.mockResolvedValue({ id: 'e1', signingSecret: 'new' });

    await controller.rotateSecret({} as Request, 'e1', {});

    expect(webhookEndpointService.rotateSigningSecret).toHaveBeenCalledWith('e1', undefined);
  });

  it('does not rotate when the caller is not an admin', async () => {
    options.assertAdmin.mockImplementationOnce(() => {
      throw new ForbiddenException();
    });

    await expect(controller.rotateSecret({} as Request, 'e1', {})).rejects.toBeInstanceOf(ForbiddenException);
    expect(webhookEndpointService.rotateSigningSecret).not.toHaveBeenCalled();
  });
});

describe('WebhookEndpointsController list', () => {
  const webhookEndpointService = { list: jest.fn() };
  const options = { assertAdmin: jest.fn() };
  let controller: WebhookEndpointsController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new WebhookEndpointsController(
      webhookEndpointService as never,
      {} as never,
      {} as never,
      options as never,
    );
  });

  it('passes limit, offset and search to the service', async () => {
    webhookEndpointService.list.mockResolvedValue([]);

    await controller.list({} as Request, 26, 50, 'billing');

    expect(options.assertAdmin).toHaveBeenCalled();
    expect(webhookEndpointService.list).toHaveBeenCalledWith(26, 50, 'billing');
  });

  it('defaults to the first ten endpoints without a search', async () => {
    webhookEndpointService.list.mockResolvedValue([]);

    await controller.list({} as Request);

    expect(webhookEndpointService.list).toHaveBeenCalledWith(10, 0, undefined);
  });
});

describe('WebhookEndpointsController deliveries', () => {
  it('lists the first ten deliveries of an existing webhook', async () => {
    const endpoints = { get: jest.fn() };
    const deliveries = { list: jest.fn().mockResolvedValue({ items: [], total: 0 }) };
    const controller = new WebhookEndpointsController(
      endpoints as never,
      deliveries as never,
      {} as never,
      { assertAdmin: jest.fn() } as never,
    );

    await expect(controller.listDeliveries({} as Request, 'e1')).resolves.toEqual({ items: [], total: 0 });
    expect(endpoints.get).toHaveBeenCalledWith('e1');
    expect(deliveries.list).toHaveBeenCalledWith('e1', 10, 0);
  });
});
