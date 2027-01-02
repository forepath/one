import { DocumentPartyKind } from '@decabill/documents-api';

import { documentSigningUrl, documentVerifyUrl } from './document-urls.utils';

describe('addresses of documents', () => {
  const url = (kind: string, link?: string) => documentSigningUrl('https://console', { id: 'd1' }, { kind }, link);

  it('leads people with an account into the console', () => {
    expect(url(DocumentPartyKind.CUSTOMER)).toBe('https://console/documents/d1/sign');
    expect(url(DocumentPartyKind.EMPLOYEE, ' ')).toBe('https://console/administration/documents/d1/sign');
  });

  it('leads others to their personal page', () => {
    expect(url(DocumentPartyKind.EXTERNAL, 'to/ken')).toBe('https://console/sign/to%2Fken');
    expect(url(DocumentPartyKind.EXTERNAL, 'https://other/sign/x')).toBe('https://other/sign/x');
  });

  it('leads to the check of a Document ID', () => {
    expect(documentVerifyUrl('https://console', 'a b')).toBe('https://console/verify?documentId=a%20b');
  });
});
