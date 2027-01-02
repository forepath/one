import { DocumentFieldType } from '@decabill/documents-api';

import type { DocumentFieldEntity } from '../entities/document-field.entity';
import type { FieldValues, FieldValuesInput } from '../types/document-signatures.types';

import { resolveFieldValues } from './field-values.utils';

const field = (fieldKey: string, type: DocumentFieldType, required = true): DocumentFieldEntity =>
  ({ fieldKey, type, required }) as DocumentFieldEntity;
const resolve = (fields: DocumentFieldEntity[], overrides: Partial<FieldValuesInput> = {}): FieldValues =>
  resolveFieldValues({
    fields,
    given: {},
    hasSignature: true,
    hasInitials: false,
    partyName: 'Erika Employee',
    location: 'Munich',
    language: 'de',
    timeZone: 'Europe/Berlin',
    signedAt: new Date('2026-12-31T23:30:00Z'),
    ...overrides,
  });

describe('resolveFieldValues', () => {
  it('fills date, name and place by itself, the date in the time zone of the signer', () => {
    const fields = [
      field('date', DocumentFieldType.DATE),
      field('name', DocumentFieldType.NAME),
      field('place', DocumentFieldType.LOCATION),
    ];

    expect(resolve(fields).stored).toEqual({ date: '01.01.2027', name: 'Erika Employee', place: 'Munich' });
    expect(resolve(fields, { given: { name: ' E. Employee ', place: 'Berlin' } }).stored).toMatchObject({
      name: 'E. Employee',
      place: 'Berlin',
    });
  });

  it('only notes for the evidence that there is an image', () => {
    const fields = [field('sig', DocumentFieldType.SIGNATURE), field('ini', DocumentFieldType.INITIALS, false)];

    expect(resolve(fields)).toEqual({ stored: { sig: null, ini: null }, hashed: { sig: 'signed', ini: '' } });
    expect(() => resolve(fields, { hasSignature: false })).toThrow('signatureImage is required');
    expect(() => resolve([field('ini', DocumentFieldType.INITIALS)])).toThrow('initialsImage is required');
  });

  it('checks boxes and texts', () => {
    const agree = [field('agree', DocumentFieldType.CHECKBOX)];
    const note = [field('note', DocumentFieldType.TEXT, false)];

    expect(resolve(agree, { given: { agree: true } }).hashed).toEqual({ agree: 'true' });
    expect(() => resolve(agree)).toThrow('must be checked');
    expect(() => resolve(agree, { given: { agree: 'yes' } })).toThrow('must be true or false');
    expect(resolve(note)).toEqual({ stored: { note: null }, hashed: { note: '' } });
    expect(() => resolve(note, { given: { note: true } })).toThrow('must be text');
    expect(() => resolve(note, { given: { note: 'x'.repeat(501) } })).toThrow('must not exceed 500');
    expect(() => resolve([field('text', DocumentFieldType.TEXT)])).toThrow('Field text is required');
  });

  it('refuses fields that the party does not have', () => {
    expect(() => resolve([], { given: { other: 'x' } })).toThrow('Unknown field other');
  });
});
