import { computed, signal } from '@angular/core';
import type { DocumentSigningField, DocumentSigningSession } from '@decabill/documents-api';

import type { SigningFieldValues } from '../types/signing-fields.types';

import { browserTimeZone, signingFieldPayload } from './signing-fields.utils';

/** What the signer has entered for the own fields. */
export class SigningForm {
  readonly textValues = signal<Record<string, string>>({});
  readonly checkedValues = signal<Record<string, boolean>>({});
  readonly signatureImage = signal<string | null>(null);
  readonly initialsImage = signal<string | null>(null);
  readonly location = signal('');
  readonly values = computed<SigningFieldValues>(() => ({
    text: this.textValues(),
    checked: this.checkedValues(),
    signatureImage: this.signatureImage(),
    initialsImage: this.initialsImage(),
    location: this.location(),
  }));

  imageOf({ type }: DocumentSigningField): string | null {
    if (type === 'signature') return this.signatureImage();

    return type === 'initials' ? this.initialsImage() : null;
  }

  textOf({ key, type }: DocumentSigningField): string {
    const text = this.textValues()[key];

    return type === 'location' ? text || this.location() : (text ?? '');
  }

  setChecked({ key }: DocumentSigningField, isChecked: boolean): void {
    this.checkedValues.update((values) => ({ ...values, [key]: isChecked }));
  }

  /** Takes over what was entered in the dialog of a field. */
  setField({ key, type }: DocumentSigningField, text: string, image: string | null): void {
    if (type === 'signature') {
      this.signatureImage.set(image);
    } else if (type === 'initials') {
      this.initialsImage.set(image);
    } else {
      this.textValues.update((values) => ({ ...values, [key]: text }));

      // The first place entered also becomes the signing location (stamp).
      if (type === 'location' && !this.location().trim()) this.location.set(text.trim());
    }
  }

  /** Location from the city of the profile, names from the party. Input of the signer stays. */
  prefill({ fields, locationSuggestion, party }: DocumentSigningSession, hasLocation: boolean): void {
    if (hasLocation && !this.location() && locationSuggestion) this.location.set(locationSuggestion);

    const names: Record<string, string> = {};

    for (const { own, type, key, value } of fields) {
      if (own && type === 'name' && !this.textValues()[key]) names[key] = value ?? party.name;
    }

    if (Object.keys(names).length) this.textValues.update((values) => ({ ...names, ...values }));
  }

  /** The part of the request that is the same for electronic and paper signatures. */
  toRequest(fields: readonly DocumentSigningField[]): {
    fields: Record<string, string | boolean>;
    timeZone: string;
    consent: true;
  } {
    return { fields: signingFieldPayload(fields, this.values()), timeZone: browserTimeZone(), consent: true };
  }

  reset(): void {
    this.textValues.set({});
    this.checkedValues.set({});
    this.signatureImage.set(null);
    this.initialsImage.set(null);
    this.location.set('');
  }
}
