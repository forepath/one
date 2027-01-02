import { InjectionToken, type Type } from '@angular/core';

/** What the documents area shows on pages of other areas. Use them with the directives of the console. */
export const LINKED_DOCUMENTS = new InjectionToken<Type<unknown>>('DECABILL_LINKED_DOCUMENTS');
export const DOCUMENT_TERMS_FIELDS = new InjectionToken<Type<unknown>>('DECABILL_DOCUMENT_TERMS_FIELDS');
export const DOCUMENT_TERMS_SUMMARY = new InjectionToken<Type<unknown>>('DECABILL_DOCUMENT_TERMS_SUMMARY');
export const DOCUMENT_NOTE_FIELD = new InjectionToken<Type<unknown>>('DECABILL_DOCUMENT_NOTE_FIELD');
export const DOCUMENT_NOTE_SUMMARY = new InjectionToken<Type<unknown>>('DECABILL_DOCUMENT_NOTE_SUMMARY');
