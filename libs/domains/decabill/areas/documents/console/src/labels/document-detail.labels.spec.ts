import { documentActionFeedback, documentDetailTexts } from './document-detail.labels';

describe('document detail labels', () => {
  it('names everything', () => {
    expect(Object.values(documentDetailTexts()).every((text) => text.trim().length > 0)).toBe(true);
  });

  it('confirms the actions that say nothing themselves', () => {
    expect(documentActionFeedback('send')).toBe('The document was sent for signature.');
    expect(documentActionFeedback('resend')).toBe('The invitation was sent again.');
    expect(documentActionFeedback(null)).toBeNull();
  });
});
