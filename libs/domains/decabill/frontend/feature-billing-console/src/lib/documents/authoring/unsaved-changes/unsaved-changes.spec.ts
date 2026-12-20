import { TestBed } from '@angular/core/testing';

import { UnsavedChangesDialogComponent } from '../unsaved-changes-dialog/unsaved-changes-dialog.component';

import { UnsavedChangesPrompt, documentUnsavedChangesGuard } from './unsaved-changes';

describe('unsaved changes', () => {
  it('leaves clean pages at once and asks for dirty ones', async () => {
    const prompt = new UnsavedChangesPrompt();

    expect(prompt.confirmLeave(false)).toBe(true);

    const answer = prompt.confirmLeave(true) as Promise<boolean>;

    expect(prompt.open()).toBe(true);
    prompt.answer(true);
    await expect(answer).resolves.toBe(true);
    expect(prompt.open()).toBe(false);

    const stay = prompt.ask();

    prompt.answer(false);
    await expect(stay).resolves.toBe(false);
  });

  it('delegates to the page', () => {
    const guard = documentUnsavedChangesGuard as unknown as (component: unknown) => unknown;

    expect(guard({ canDeactivate: () => false })).toBe(false);
    expect(guard(null)).toBe(true);
  });

  it('resolves the prompt from the dialog buttons', async () => {
    TestBed.configureTestingModule({});

    const prompt = new UnsavedChangesPrompt();
    const fixture = TestBed.createComponent(UnsavedChangesDialogComponent);

    fixture.componentRef.setInput('prompt', prompt);
    fixture.detectChanges();

    const answer = prompt.ask();

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const buttons = [...document.body.querySelectorAll<HTMLButtonElement>('fpc-confirm-dialog fpc-button button')];

    buttons[buttons.length - 1]?.click();
    await expect(answer).resolves.toBe(true);
  });
});
