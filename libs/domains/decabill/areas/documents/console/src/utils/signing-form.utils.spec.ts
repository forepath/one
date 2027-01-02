import type { DocumentSigningField, DocumentSigningSession } from '@decabill/documents-api';

import { SigningForm } from './signing-form.utils';

describe('SigningForm', () => {
  const field = (type: string, key: string = type) => ({ type, key, own: true }) as DocumentSigningField;
  const session = {
    fields: [field('name'), { ...field('name', 'foreign'), own: false }],
    locationSuggestion: 'Bonn',
    party: { name: 'Ada' },
  } as unknown as DocumentSigningSession;
  let form: SigningForm;

  beforeEach(() => (form = new SigningForm()));

  it('prefills what is empty and keeps what was entered', () => {
    form.prefill(session, true);
    expect(form.values()).toMatchObject({ text: { name: 'Ada' }, location: 'Bonn' });

    form.textValues.set({ name: 'Ada L.' });
    form.location.set('');
    form.prefill(session, false);
    expect(form.values()).toMatchObject({ text: { name: 'Ada L.' }, location: '' });
  });

  it('uses the first place as location of the signature', () => {
    form.setField(field('location'), ' Berlin ', null);
    form.setField(field('location', 'second'), 'Kiel', null);

    expect(form.location()).toBe('Berlin');
    expect(form.textOf(field('location', 'third'))).toBe('Berlin');
    expect(form.textOf(field('text'))).toBe('');
  });

  it('keeps one image for all fields of a kind, and forgets everything on request', () => {
    form.setField(field('signature'), '', 'sig');
    form.setField(field('initials'), '', 'ini');
    form.setChecked(field('checkbox'), true);

    expect([field('signature', 'other'), field('initials'), field('text')].map((one) => form.imageOf(one))).toEqual([
      'sig',
      'ini',
      null,
    ]);
    expect(form.toRequest([field('checkbox')])).toMatchObject({ fields: { checkbox: true }, consent: true });

    form.reset();
    expect(form.values()).toEqual({ text: {}, checked: {}, signatureImage: null, initialsImage: null, location: '' });
  });
});
