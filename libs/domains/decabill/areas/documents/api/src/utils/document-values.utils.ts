import type { DocumentPersonProfile } from '../types/document-context.types';

/** The value as text. `undefined` when it is empty. */
export function toDocumentText(value: unknown): string | undefined {
  return value === null || value === undefined ? undefined : String(value).trim() || undefined;
}

export const personNameOf = (
  person: Pick<DocumentPersonProfile, 'firstName' | 'lastName'> | null,
): string | undefined => toDocumentText([person?.firstName, person?.lastName].filter(toDocumentText).join(' '));

type DocumentAddress = Pick<DocumentPersonProfile, 'addressLine1' | 'addressLine2' | 'postalCode' | 'city' | 'country'>;

/** An address in one line. `nameCountry` writes the country in the language of the document. */
export const addressLineOf = (address: DocumentAddress, nameCountry: (code: string) => string): string =>
  [
    address.addressLine1,
    address.addressLine2,
    [address.postalCode, address.city].filter(toDocumentText).join(' '),
    address.country ? nameCountry(address.country) : undefined,
  ]
    .map(toDocumentText)
    .filter(Boolean)
    .join(', ');
