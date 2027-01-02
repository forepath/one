import { PublicDocumentSigningController } from './public-document-signing.controller';

describe('PublicDocumentSigningController', () => {
  const service = {
    session: jest.fn(),
    content: jest.fn(async () => ({ number: 'DOC-1', pdf: Buffer.from('%PDF') })),
    requestCode: jest.fn(),
    verifyCode: jest.fn(),
    sign: jest.fn(),
    decline: jest.fn(),
    paperUpload: jest.fn(),
  };
  const controller = new PublicDocumentSigningController(service as never);
  const request = { ip: '203.0.113.7', headers: { 'user-agent': 'Browser' } } as never;
  const meta = { ipAddress: '203.0.113.7', userAgent: 'Browser' };

  it('needs nothing but the secret link', async () => {
    const dto = { code: 'ABC123' } as never;

    await controller.session('token', request);
    await controller.requestCode('token', request);
    await controller.verifyCode('token', dto, request);
    await controller.sign('token', dto, request);
    await controller.decline('token', dto, request);
    await controller.paper('token', undefined, dto, request);

    expect(service.session).toHaveBeenCalledWith('token', meta);
    expect(service.requestCode).toHaveBeenCalledWith('token', meta);
    expect(service.verifyCode).toHaveBeenCalledWith('token', 'ABC123', meta);
    expect(service.sign).toHaveBeenCalledWith('token', dto, meta);
    expect(service.decline).toHaveBeenCalledWith('token', dto, meta);
    expect(service.paperUpload).toHaveBeenCalledWith('token', undefined, dto, meta);
    expect((await controller.content('token')).getHeaders().disposition).toBe('inline; filename="DOC-1.pdf"');
  });

  it('allows ten requests per minute and keeps links out of caches', () => {
    const metadata = (target: object): unknown[] =>
      Reflect.getMetadataKeys(target).map((key) => Reflect.getMetadata(key, target));

    expect(metadata(PublicDocumentSigningController)).toEqual(expect.arrayContaining([10, 60_000]));

    for (const method of ['session', 'content', 'requestCode', 'verifyCode', 'sign', 'decline', 'paper'] as const) {
      expect(metadata(PublicDocumentSigningController.prototype[method]).flat()).toContainEqual({
        name: 'Cache-Control',
        value: 'no-store',
      });
    }

    expect(metadata(PublicDocumentSigningController.prototype.session).flat()).toContainEqual({
      name: 'Referrer-Policy',
      value: 'no-referrer',
    });
  });
});
