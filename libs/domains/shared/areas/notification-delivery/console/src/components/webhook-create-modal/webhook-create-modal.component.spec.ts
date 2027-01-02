import { TestBed } from '@angular/core/testing';

import { provideWebhookTokens } from '../../testing/webhooks.testing';
import { WebhookFormComponent } from '../webhook-form/webhook-form.component';

import { WebhookCreateModalComponent } from './webhook-create-modal.component';

describe('WebhookCreateModalComponent', () => {
  const create = () => {
    TestBed.configureTestingModule({ providers: [provideWebhookTokens()] });
    const fixture = TestBed.createComponent(WebhookCreateModalComponent);
    const saved = jest.fn();

    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentRef.setInput('eventTypes', ['order.placed']);
    fixture.detectChanges();

    return { fixture, saved };
  };
  const form = (fixture: ReturnType<typeof create>['fixture']) =>
    fixture.debugElement.query(({ componentInstance }) => componentInstance instanceof WebhookFormComponent);

  it('saves a complete form only', () => {
    const { fixture, saved } = create();
    const submit = () =>
      fixture.debugElement.query(({ name }) => name === 'form').triggerEventHandler('ngSubmit', undefined);

    submit();
    expect(saved).not.toHaveBeenCalled();

    const { value } = form(fixture).componentInstance as WebhookFormComponent;

    value.update((current) => ({
      ...current,
      name: 'Shop',
      url: 'https://example.com',
      subscribedEvents: ['order.placed'],
    }));
    submit();
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ name: 'Shop', subscribedEvents: ['order.placed'] }));
  });

  it('shows the error in the form', () => {
    const { fixture } = create();

    fixture.componentRef.setInput('error', 'URL is invalid');
    fixture.detectChanges();

    expect(document.body.textContent).toContain('URL is invalid');
  });

  it('shows the secret instead of the form after saving', () => {
    const { fixture } = create();

    fixture.componentRef.setInput('signingSecret', 'whsec_1');
    fixture.detectChanges();

    expect(document.body.textContent).toContain('whsec_1');
    expect(form(fixture)).toBeNull();
  });
});
