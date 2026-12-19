import {
  attachmentResponseContentType,
  ProjectTicketAttachmentsController,
  SAFE_ATTACHMENT_CONTENT_TYPES,
} from './project-ticket-attachments.controller';

describe('ProjectTicketAttachmentsController', () => {
  const projectId = '11111111-1111-4111-8111-111111111111';
  const ticketId = '22222222-2222-4222-8222-222222222222';
  const attachmentId = '33333333-3333-4333-8333-333333333333';

  function download(contentType: string) {
    const attachments = {
      download: jest.fn().mockResolvedValue({
        buffer: Buffer.from('<script>alert(1)</script>'),
        meta: { contentType, fileName: 'evil.html' },
      }),
    };
    const controller = new ProjectTicketAttachmentsController(attachments as never, {} as never);
    const headers: Record<string, string> = {};
    const res = { setHeader: jest.fn((name: string, value: string) => (headers[name] = value)) };

    return { run: () => controller.download(projectId, ticketId, attachmentId, {} as never, res as never), headers };
  }

  it('serves unknown or active content types as an octet-stream download that is never sniffed', async () => {
    const { run, headers } = download('text/html');

    await run();

    expect(headers['Content-Type']).toBe('application/octet-stream');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Content-Disposition']).toMatch(/^attachment;/);
  });

  it('keeps allowlisted types (still as an attachment)', async () => {
    const { run, headers } = download('application/pdf');

    await run();

    expect(headers['Content-Type']).toBe('application/pdf');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Content-Disposition']).toMatch(/^attachment;/);
  });

  it('maps stored content types to the response type', () => {
    expect(attachmentResponseContentType('image/svg+xml')).toBe('application/octet-stream');
    expect(attachmentResponseContentType('IMAGE/PNG')).toBe('image/png');
    expect(attachmentResponseContentType('text/plain; charset=iso-8859-1')).toBe('text/plain; charset=utf-8');
    expect(attachmentResponseContentType(null)).toBe('application/octet-stream');
    expect([...SAFE_ATTACHMENT_CONTENT_TYPES]).toEqual([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/gif',
      'image/webp',
      'text/plain',
    ]);
  });

  describe('live board updates', () => {
    function setup(broadcast = jest.fn().mockResolvedValue(undefined)) {
      const attachments = {
        upload: jest.fn().mockResolvedValue({ id: attachmentId }),
        delete: jest.fn().mockResolvedValue(undefined),
      };
      const tickets = { broadcastTicketChanged: broadcast };
      const controller = new ProjectTicketAttachmentsController(attachments as never, tickets as never);

      return { controller, attachments, broadcast };
    }

    it('broadcasts the ticket after an upload and after a delete', async () => {
      const { controller, broadcast } = setup();
      const req = {} as never;

      await expect(controller.upload(projectId, ticketId, { buffer: Buffer.from('x') }, req)).resolves.toEqual({
        id: attachmentId,
      });
      expect(broadcast).toHaveBeenLastCalledWith(projectId, ticketId, req);

      await controller.delete(projectId, ticketId, attachmentId, req);
      expect(broadcast).toHaveBeenCalledTimes(2);
    });

    it('does not fail the request when the broadcast fails', async () => {
      const { controller, attachments } = setup(jest.fn().mockRejectedValue(new Error('socket down')));

      await expect(controller.upload(projectId, ticketId, { buffer: Buffer.from('x') }, {} as never)).resolves.toEqual({
        id: attachmentId,
      });
      await expect(controller.delete(projectId, ticketId, attachmentId, {} as never)).resolves.toBeUndefined();
      expect(attachments.delete).toHaveBeenCalled();
    });

    it('does not broadcast when the attachment change fails', async () => {
      const { controller, attachments, broadcast } = setup();

      attachments.upload.mockRejectedValueOnce(new Error('too large'));
      await expect(controller.upload(projectId, ticketId, { buffer: Buffer.from('x') }, {} as never)).rejects.toThrow(
        'too large',
      );
      expect(broadcast).not.toHaveBeenCalled();
    });
  });
});
