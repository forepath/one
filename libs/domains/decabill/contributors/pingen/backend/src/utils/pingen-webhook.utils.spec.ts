import { parseWebhookBody } from './pingen-webhook.utils';

describe('parseWebhookBody', () => {
  it('reads objects only', () => {
    expect(parseWebhookBody('{"data":{"type":"webhook_sent"}}')).toEqual({ data: { type: 'webhook_sent' } });
    expect(['not json', 'null', '1'].map(parseWebhookBody)).toEqual([null, null, null]);
  });
});
