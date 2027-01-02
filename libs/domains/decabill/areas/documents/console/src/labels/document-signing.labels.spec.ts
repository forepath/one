import {
  documentFieldTypeLabel,
  documentPartyStatusTone,
  documentStatusLabel,
  documentStatusTone,
} from './document-signing.labels';

describe('signing-ui', () => {
  it('labels and tones statuses', () => {
    expect(documentStatusLabel('in_progress')).toBe('Awaiting signatures');
    expect(documentStatusTone('completed')).toBe('success');
    expect(documentStatusTone('declined')).toBe('danger');
    expect(documentPartyStatusTone('invited')).toBe('primary');
    expect(documentFieldTypeLabel('location')).toBe('Place');
  });
});
