import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { DocumentSigningService, paperSignatureFormData, pngDataUrlToBlob } from './document-signing.service';

describe('DocumentSigningService', () => {
  let service: DocumentSigningService;
  let httpMock: HttpTestingController;
  const apiUrl = 'http://localhost:3200/api';
  const png = 'data:image/png;base64,iVBORw0KGgo=';

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } }],
    });
    service = TestBed.inject(DocumentSigningService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('builds the base URL per signer kind', () => {
    expect(service.baseUrl({ kind: 'customer', documentId: 'd1' })).toBe(`${apiUrl}/documents/d1/signing`);
    expect(service.baseUrl({ kind: 'employee', documentId: 'd1' })).toBe(
      `${apiUrl}/admin/billing/documents/d1/signing`,
    );
    expect(service.baseUrl({ kind: 'public', token: 'a/b' })).toBe(`${apiUrl}/public/documents/sign/a%2Fb`);
  });

  it('loads the session and the content PDF', () => {
    service.getSession({ kind: 'customer', documentId: 'd1' }).subscribe();
    httpMock.expectOne(`${apiUrl}/documents/d1/signing`).flush({});

    service.getContent({ kind: 'public', token: 't1' }).subscribe((bytes) => expect(bytes).toBeInstanceOf(ArrayBuffer));
    const request = httpMock.expectOne(`${apiUrl}/public/documents/sign/t1/content`);

    expect(request.request.responseType).toBe('arraybuffer');
    request.flush(new ArrayBuffer(4));
  });

  it('confirms accounts via confirm and external signers via verify-code', () => {
    service.confirm({ kind: 'employee', documentId: 'd1' }, { currentPassword: 'pw' }).subscribe();
    const account = httpMock.expectOne(`${apiUrl}/admin/billing/documents/d1/signing/confirm`);

    expect(account.request.body).toEqual({ currentPassword: 'pw' });
    account.flush({});

    service.confirm({ kind: 'public', token: 't1' }, { code: 'ABC123', currentPassword: 'ignored' }).subscribe();
    const external = httpMock.expectOne(`${apiUrl}/public/documents/sign/t1/verify-code`);

    expect(external.request.body).toEqual({ code: 'ABC123' });
    external.flush({});
  });

  it('requests codes, signs and declines', () => {
    const target = { kind: 'customer', documentId: 'd1' } as const;

    service.requestCode(target).subscribe();
    httpMock.expectOne(`${apiUrl}/documents/d1/signing/request-code`).flush({ message: 'sent' });

    service
      .sign(target, { confirmationToken: 'tok', timeZone: 'Europe/Berlin', consent: true, signatureImage: png })
      .subscribe();
    const sign = httpMock.expectOne(`${apiUrl}/documents/d1/signing/sign`);

    expect(sign.request.method).toBe('POST');
    expect(sign.request.body.confirmationToken).toBe('tok');
    sign.flush({});

    service.decline(target, { reason: 'No' }).subscribe();
    expect(httpMock.expectOne(`${apiUrl}/documents/d1/signing/decline`).request.body).toEqual({ reason: 'No' });
  });

  it('uploads paper signatures as multipart (own and on behalf of a party)', () => {
    const scan = new File([new Uint8Array([1, 2])], 'scan.pdf', { type: 'application/pdf' });

    service
      .paper({ kind: 'public', token: 't1' }, { scan, signatureImage: png, confirmationToken: 'tok', timeZone: 'UTC' })
      .subscribe();
    const own = httpMock.expectOne(`${apiUrl}/public/documents/sign/t1/paper`);

    expect(own.request.body).toBeInstanceOf(FormData);
    expect((own.request.body as FormData).get('confirmationToken')).toBe('tok');
    own.flush({});

    service
      .paperForParty('d1', 'p1', { scan, signatureImage: png, confirmationToken: 'tok', timeZone: 'UTC' })
      .subscribe();
    const behalf = httpMock.expectOne(`${apiUrl}/admin/billing/documents/d1/parties/p1/paper`);

    expect((behalf.request.body as FormData).get('confirmationToken')).toBeNull();
    behalf.flush({});
  });

  it('builds the paper form data', () => {
    const scan = new File([new Uint8Array([1])], 'scan.png', { type: 'image/png' });
    const body = paperSignatureFormData({
      scan,
      signatureImage: png,
      initialsImage: png,
      fields: { f1: 'x', c1: true },
      location: ' Berlin ',
      timeZone: 'Europe/Berlin',
      consent: true,
    });

    expect(body.get('scan')).toBeTruthy();
    expect(body.get('signature')).toBeTruthy();
    expect(body.get('initials')).toBeTruthy();
    expect(body.get('fields')).toBe(JSON.stringify({ f1: 'x', c1: true }));
    expect(body.get('location')).toBe('Berlin');
    expect(body.get('timeZone')).toBe('Europe/Berlin');
    expect(body.get('consent')).toBe('true');
  });

  it('converts PNG data URLs to blobs', () => {
    const blob = pngDataUrlToBlob(png);

    expect(blob.type).toBe('image/png');
    expect(blob.size).toBeGreaterThan(0);
  });
});
