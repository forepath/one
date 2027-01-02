import { TestBed } from '@angular/core/testing';
import { WebhookAuthType } from '@forepath/notification-delivery-api';

import { createTestWebhook, provideWebhookTokens } from '../../testing/webhooks.testing';
import type { WebhookFormValue } from '../../types/webhooks.types';
import { toWebhookForm } from '../../utils/webhook-form.utils';

import { WebhookFormComponent } from './webhook-form.component';

describe('WebhookFormComponent', () => {
  const create = async (change: Partial<WebhookFormValue> = {}, hasWorkspaces = false) => {
    TestBed.configureTestingModule({ providers: [provideWebhookTokens({ hasWorkspaces })] });
    const fixture = TestBed.createComponent(WebhookFormComponent);

    fixture.componentRef.setInput('value', { ...toWebhookForm(createTestWebhook()), ...change });
    fixture.componentRef.setInput('idPrefix', 'edit');
    fixture.componentRef.setInput('eventTypes', ['order.placed', 'invoice.paid']);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    return { component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  };

  it('shows the webhook with names of its events', async () => {
    const { element } = await create();

    expect(element.querySelector<HTMLInputElement>('#editName')?.value).toBe('Shop');
    expect(element.textContent).toContain('Order placed');
    expect(element.textContent).toContain('Invoice paid');
  });

  it('changes one field and keeps the others', async () => {
    const { component, element } = await create();
    const field = element.querySelector<HTMLInputElement>('input[type="text"], input:not([type])');

    if (field) {
      field.value = 'New';
      field.dispatchEvent(new Event('input'));
    }

    expect(component.value()).toMatchObject({ name: 'New', url: 'https://example.com/hook' });
  });

  it('asks for the sign-in only where it is needed', async () => {
    const { element } = await create();

    expect(element.textContent).not.toContain('Header name');
    TestBed.resetTestingModule();
    expect((await create({ authType: WebhookAuthType.CUSTOM_HEADER })).element.textContent).toContain('Header name');
  });

  it('offers workspaces where the application has them', async () => {
    expect((await create()).element.textContent).not.toContain('Alpha');
    TestBed.resetTestingModule();
    expect((await create({}, true)).element.textContent).toContain('Alpha');
  });
});
