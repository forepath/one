import { TestBed } from '@angular/core/testing';
import { FpcConflictDialogComponent } from '@forepath/shared/frontend/ui-components';

import { createTestWebhook, provideWebhookTokens } from '../../testing/webhooks.testing';
import { WebhookFormComponent } from '../webhook-form/webhook-form.component';

import { WebhookEditModalComponent } from './webhook-edit-modal.component';

describe('WebhookEditModalComponent', () => {
  const create = () => {
    TestBed.configureTestingModule({ providers: [provideWebhookTokens()] });
    const fixture = TestBed.createComponent(WebhookEditModalComponent);
    const component = fixture.componentInstance;
    const saved = jest.fn();

    component.saved.subscribe(saved);
    component.conflictClosed.subscribe(() => fixture.componentRef.setInput('conflict', null));
    fixture.componentRef.setInput('webhook', createTestWebhook());
    fixture.componentRef.setInput('eventTypes', ['order.placed']);
    fixture.detectChanges();
    const find = <T>(type: new (...args: never[]) => T): T =>
      fixture.debugElement.query(({ componentInstance }) => componentInstance instanceof type).componentInstance as T;

    return {
      fixture,
      saved,
      rename: (name: string) => find(WebhookFormComponent).value.update((value) => ({ ...value, name })),
      dialog: () => find(FpcConflictDialogComponent),
      submit: () =>
        fixture.debugElement.query(({ name }) => name === 'form').triggerEventHandler('ngSubmit', undefined),
      meetConflict: () => {
        fixture.componentRef.setInput(
          'conflict',
          createTestWebhook({ version: 'v2', name: 'Theirs', url: 'https://theirs.example.com' }),
        );
        fixture.detectChanges();
      },
    };
  };

  it('saves the changes of the webhook that was loaded', () => {
    const { rename, submit, saved } = create();

    rename('Mine');
    submit();

    expect(saved).toHaveBeenCalledWith({
      webhook: expect.objectContaining({ version: 'v1' }),
      changes: expect.objectContaining({ name: 'Mine' }),
    });
  });

  it('shows both versions when somebody else was faster', () => {
    const { rename, meetConflict, dialog } = create();

    rename('Mine');
    meetConflict();

    expect(dialog().rows()).toEqual([
      { field: 'name', label: 'Name', mine: 'Mine', current: 'Theirs', isMine: true },
      expect.objectContaining({ field: 'url', current: 'https://theirs.example.com', isMine: false }),
    ]);
  });

  it('puts the own changes on top of the saved webhook', () => {
    const { rename, meetConflict, dialog, submit, saved } = create();

    rename('Mine');
    meetConflict();
    dialog().applied.emit();
    submit();

    expect(saved).toHaveBeenCalledWith({
      webhook: expect.objectContaining({ version: 'v2' }),
      changes: expect.objectContaining({ name: 'Mine', url: 'https://theirs.example.com' }),
    });
  });

  it('or takes over the saved webhook', () => {
    const { rename, meetConflict, dialog, submit, saved } = create();

    rename('Mine');
    meetConflict();
    dialog().discarded.emit();
    submit();

    expect(saved).toHaveBeenCalledWith(
      expect.objectContaining({ changes: expect.objectContaining({ name: 'Theirs' }) }),
    );
  });
});
