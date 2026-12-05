import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';

import { MAX_ATTACHMENT_BYTES } from '../services/agenstra-attachments.service';

import { ATTACHMENT_UPLOAD_OPTIONS, AttachmentsController } from './attachments.controller';

describe('AttachmentsController upload limits', () => {
  it('limits multipart uploads to the attachment maximum', () => {
    expect(ATTACHMENT_UPLOAD_OPTIONS.limits.fileSize).toBe(MAX_ATTACHMENT_BYTES);
    expect(ATTACHMENT_UPLOAD_OPTIONS.limits.files).toBe(1);
  });

  it.each(['uploadTicket', 'uploadPage', 'uploadChat'] as const)('%s uses a file interceptor', (method) => {
    const handler = AttachmentsController.prototype[method];
    const interceptors = Reflect.getMetadata(INTERCEPTORS_METADATA, handler) as unknown[];

    expect(interceptors).toHaveLength(1);
  });
});
