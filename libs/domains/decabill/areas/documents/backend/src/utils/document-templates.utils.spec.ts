import {
  readDocumentContentTemplate,
  readDocumentProtocolTemplate,
  readDocumentStampFont,
} from './document-templates.utils';

describe('files for the PDFs of documents', () => {
  it('are found and only read once', () => {
    expect(readDocumentContentTemplate()).toContain('<html');
    expect(readDocumentProtocolTemplate()).toContain('<html');
    expect(readDocumentContentTemplate()).not.toBe(readDocumentProtocolTemplate());
    expect(readDocumentStampFont()).toBe(readDocumentStampFont());
  });
});
