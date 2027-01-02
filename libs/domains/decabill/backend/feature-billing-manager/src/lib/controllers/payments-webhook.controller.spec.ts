import { BadRequestException, NotFoundException } from '@nestjs/common';

import { PaymentsWebhookController } from './payments-webhook.controller';

describe('PaymentsWebhookController', () => {
  const payments = { findWebhookSignatureHeader: jest.fn(), handleWebhook: jest.fn() };
  const controller = new PaymentsWebhookController(payments as never);
  const rawBody = Buffer.from('{"id":"evt_1"}');

  beforeEach(() => {
    jest.resetAllMocks();
    payments.findWebhookSignatureHeader.mockReturnValue('stripe-signature');
  });

  it('hands the raw body and the signature of the processor over', async () => {
    await expect(controller.handle('stripe', { 'stripe-signature': 'sig' }, { rawBody } as never)).resolves.toEqual({
      received: true,
    });
    expect(payments.findWebhookSignatureHeader).toHaveBeenCalledWith('stripe');
    expect(payments.handleWebhook).toHaveBeenCalledWith('stripe', rawBody, 'sig');
  });

  it('uses the parsed body when there is no raw one', async () => {
    await controller.handle('stripe', {}, { body: { id: 'evt_1' } } as never);
    await controller.handle('stripe', {}, { body: '{"id":"evt_1"}' } as never);

    expect(payments.handleWebhook.mock.calls).toEqual([
      ['stripe', rawBody, undefined],
      ['stripe', rawBody, undefined],
    ]);
  });

  it('answers 404 for processors that are not there', async () => {
    payments.findWebhookSignatureHeader.mockReturnValue(null);

    await expect(controller.handle('acme', {}, { rawBody } as never)).rejects.toBeInstanceOf(NotFoundException);
    expect(payments.handleWebhook).not.toHaveBeenCalled();
  });

  it('answers 400 without the reason when the processing fails', async () => {
    payments.handleWebhook.mockRejectedValue(new Error('invalid'));

    await expect(controller.handle('stripe', {}, { rawBody } as never)).rejects.toThrow(
      new BadRequestException('Webhook processing failed'),
    );
  });
});
