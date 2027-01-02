import { TestBed } from '@angular/core/testing';

import { UnsavedChangesPrompt } from '../../utils/unsaved-changes.utils';

import { UnsavedChangesDialogComponent } from './unsaved-changes-dialog.component';

describe('UnsavedChangesDialogComponent', () => {
  it('asks before changes are lost', () => {
    const fixture = TestBed.createComponent(UnsavedChangesDialogComponent);

    fixture.componentRef.setInput('prompt', new UnsavedChangesPrompt());
    fixture.detectChanges();
    expect(fixture.componentInstance.title).toBe('Leave without saving?');
    expect(fixture.componentInstance.leaveLabel).toBe('Discard changes');
  });
});
