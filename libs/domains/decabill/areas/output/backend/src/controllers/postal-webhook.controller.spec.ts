import { IS_PUBLIC_KEY } from '@forepath/identity/backend';
import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';

import { PostalWebhookController } from './postal-webhook.controller';

describe('PostalWebhookController', () => {
  const letters = { receive: jest.fn() };
  const controller = new PostalWebhookController(letters as never);
  const request = (rawBody: Buffer | undefined, headers: Record<string, string> = {}) =>
    ({ rawBody, headers, body: {} }) as never;

  beforeEach(() => jest.clearAllMocks());

  it('is public (authenticity is the provider signature)', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PostalWebhookController.prototype.receiveStatus)).toBe(true);
  });

  it('passes the raw body and headers to the service', async () => {
    const body = Buffer.from('{"data":{}}');

    await expect(controller.receiveStatus('pingen', request(body, { signature: 'abc' }))).resolves.toEqual({
      received: true,
    });
    expect(letters.receive).toHaveBeenCalledWith('pingen', '{"data":{}}', { signature: 'abc' });
  });

  it('rejects malformed provider names, missing and oversized bodies', async () => {
    await expect(controller.receiveStatus('../stripe', request(Buffer.from('{}')))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(controller.receiveStatus('pingen', request(undefined))).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.receiveStatus('pingen', request(Buffer.alloc(300 * 1024)))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(letters.receive).not.toHaveBeenCalled();
  });

  it('propagates signature failures', async () => {
    letters.receive.mockRejectedValueOnce(new UnauthorizedException('Invalid webhook signature'));

    await expect(controller.receiveStatus('pingen', request(Buffer.from('{}')))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
