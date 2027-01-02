import { BillingEmailAttachmentResolver } from '../email/billing-email-attachment.resolver';

import { EmailAttachmentsService } from './email-attachments.service';

describe('EmailAttachmentsService', () => {
  it('asks the resolver of the billing module, which checks the tenant', async () => {
    const files = [{ filename: 'a.pdf', content: Buffer.from('a') }];
    const resolve = jest.fn().mockResolvedValue(files);
    const get = jest.fn().mockReturnValue({ resolve });
    const refs = [{ storageKey: 'k', filename: 'a.pdf' }];

    await expect(new EmailAttachmentsService({ get } as never).resolve(refs)).resolves.toBe(files);
    expect(get).toHaveBeenCalledWith(BillingEmailAttachmentResolver, { strict: false });
    expect(resolve).toHaveBeenCalledWith(refs);
  });
});
