import { localizeTaxNote, taxNoteText } from './tax-note.utils';

describe('tax notes in the document language', () => {
  it('has no sentence for domestic VAT and unknown treatments', () => {
    expect(taxNoteText('domestic_vat', 'de')).toBe('');
    expect(taxNoteText('toString')).toBe('');
  });

  it('translates generated notes between languages and keeps typed notes', () => {
    expect(localizeTaxNote(taxNoteText('eu_b2c_oss', 'en'), 'de')).toBe(taxNoteText('eu_b2c_oss', 'de'));
    expect(localizeTaxNote(taxNoteText('eu_b2c_oss', 'de'), 'en')).toBe(taxNoteText('eu_b2c_oss', 'en'));
    expect(localizeTaxNote('Custom note', 'de')).toBe('Custom note');
    expect(localizeTaxNote(null, 'de')).toBeNull();
  });
});
