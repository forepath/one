import { DocumentPartyKind, DocumentSignatureMethod, DocumentSignerAuthMethod } from '@decabill/documents-api';

import type { ProtocolInput } from '../../types/document-protocol.types';

import { DocumentProtocolService } from './document-protocol.service';

describe('DocumentProtocolService', () => {
  const signature = {
    partyId: 'p1',
    roleLabel: 'Client',
    kind: DocumentPartyKind.CUSTOMER,
    name: 'Ada <b>',
    email: 'ada@example.com',
    signedAt: new Date('2026-12-19T13:05:00Z'),
    timeZone: 'UTC',
    method: DocumentSignatureMethod.ELECTRONIC,
    authMethod: DocumentSignerAuthMethod.EMAIL_CODE,
    signatureId: 's1',
    keyFingerprint: 'sha256:00',
    certificateSerial: '01',
    consentVersion: 'c1',
  };
  const input: ProtocolInput = {
    language: 'en',
    title: 'NDA',
    number: 'DOC-1',
    documentIdShort: 'abc1234',
    verifyUrl: 'https://console.example/verify',
    contentSha256: 'c'.repeat(64),
    contentPages: 1,
    completedAt: new Date('2026-12-20T10:00:00Z'),
    signatures: [
      signature,
      { ...signature, accountNumber: 'C-7' },
      { ...signature, kind: DocumentPartyKind.EMPLOYEE },
      { ...signature, kind: DocumentPartyKind.EMPLOYEE, accountNumber: 'E-9' },
      { ...signature, kind: DocumentPartyKind.EXTERNAL },
    ],
    copies: [],
    events: [{ type: 'unknown_event' as never, at: new Date('2026-12-20T10:00:00Z') }],
  };
  const service = new DocumentProtocolService(
    { renderHtmlToPdf: async (html: string) => new TextEncoder().encode(html) } as never,
    { getTenantCertificateName: () => 'Certificate name' } as never,
  );

  it('names account numbers, unknown events and a missing issuer', async () => {
    const html = (await service.render(input)).toString();

    expect(html).toContain('Ada &lt;b&gt;');
    expect(html).toContain('Certificate name');
    expect(html).toContain('C-7');
    expect(html).toContain('E-9');
    expect(html).toContain('unknown_event');
    expect(html).toContain('data:image/png;base64,');
  });
});
