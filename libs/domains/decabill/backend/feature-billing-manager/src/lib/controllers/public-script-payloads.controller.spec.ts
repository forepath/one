import { IS_PUBLIC_KEY } from '@forepath/identity/backend';
import { NotFoundException } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import type { Response } from 'express';

import type { ScriptDeliveryService } from '../services/script-delivery.service';

import { PUBLIC_SCRIPT_PAYLOAD_THROTTLE, PublicScriptPayloadsController } from './public-script-payloads.controller';

describe('PublicScriptPayloadsController', () => {
  const delivery = {
    deliver: jest.fn(),
    acknowledge: jest.fn(),
  };
  const controller = new PublicScriptPayloadsController(delivery as unknown as ScriptDeliveryService);

  it('serves the new route and the legacy cloud-init route (stubs from before the rename)', () => {
    expect(Reflect.getMetadata(PATH_METADATA, PublicScriptPayloadsController)).toEqual([
      'public/scripts/payloads',
      'public/cloud-init/payloads',
    ]);
  });

  function mockResponse() {
    const res = {
      setHeader: jest.fn(),
      type: jest.fn(),
      send: jest.fn(),
    };

    res.type.mockReturnValue(res);

    return res;
  }

  beforeEach(() => jest.clearAllMocks());

  it('is public and throttled per client', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicScriptPayloadsController)).toBe(true);
    expect(PUBLIC_SCRIPT_PAYLOAD_THROTTLE.default).toEqual({ limit: 60, ttl: 60_000 });
  });

  it('sends the payload as uncacheable plain text', async () => {
    delivery.deliver.mockResolvedValue('#!/bin/bash\necho ok');
    const res = mockResponse();

    await controller.fetchPayload('id', 'token', res as unknown as Response);

    expect(delivery.deliver).toHaveBeenCalledWith('id', 'token');
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.type).toHaveBeenCalledWith('text/plain; charset=utf-8');
    expect(res.send).toHaveBeenCalledWith('#!/bin/bash\necho ok');
  });

  it('answers every refusal with the same 404', async () => {
    delivery.deliver.mockResolvedValue(null);
    const res = mockResponse();

    await expect(controller.fetchPayload('id', undefined, res as unknown as Response)).rejects.toEqual(
      new NotFoundException('Not found'),
    );
    expect(res.send).not.toHaveBeenCalled();

    delivery.acknowledge.mockResolvedValue(false);
    await expect(controller.acknowledgePayload('id', 'token')).rejects.toEqual(new NotFoundException('Not found'));
  });

  it('acknowledges a payload', async () => {
    delivery.acknowledge.mockResolvedValue(true);

    await expect(controller.acknowledgePayload('id', 'token')).resolves.toBeUndefined();
    expect(delivery.acknowledge).toHaveBeenCalledWith('id', 'token');
  });
});
