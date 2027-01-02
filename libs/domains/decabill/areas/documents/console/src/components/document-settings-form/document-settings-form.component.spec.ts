import { TestBed } from '@angular/core/testing';
import { DOCUMENT_REMINDER_DAYS_MAX } from '@decabill/documents-api';

import type { DocumentSettingsDraft } from '../../types/document-drafts.types';

import { DocumentSettingsFormComponent } from './document-settings-form.component';

describe('DocumentSettingsFormComponent', () => {
  const settings: DocumentSettingsDraft = {
    message: 'Please sign',
    expiresOn: '',
    reminderFirstDays: null,
    reminderIntervalDays: null,
    allowPaper: false,
    sharedWithCustomer: true,
  } as DocumentSettingsDraft;

  function create(): DocumentSettingsFormComponent {
    const fixture = TestBed.createComponent(DocumentSettingsFormComponent);

    fixture.componentRef.setInput('settings', settings);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('keeps the other settings when one changes', () => {
    const form = create();
    const changed = jest.fn();

    form.settingsChange.subscribe(changed);
    form.patch({ allowPaper: true });
    expect(changed).toHaveBeenCalledWith({ ...settings, allowPaper: true });
  });

  it('only takes whole days within the limit', () => {
    const form = create();

    expect([form.days(''), form.days(null), form.days('x'), form.days(0)]).toEqual([null, null, null, null]);
    expect(form.days('2.6')).toBe(3);
    expect(form.days(100000)).toBe(DOCUMENT_REMINDER_DAYS_MAX);
  });
});
