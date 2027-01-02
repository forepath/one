import { TestBed } from '@angular/core/testing';

import { createTestWebhook } from '../../testing/webhooks.testing';

import { WebhookRotateSecretModalComponent } from './webhook-rotate-secret-modal.component';

describe('WebhookRotateSecretModalComponent', () => {
  const create = (inputs: Record<string, unknown> = {}) => {
    const fixture = TestBed.createComponent(WebhookRotateSecretModalComponent);
    const rotated = jest.fn();

    fixture.componentInstance.rotated.subscribe(rotated);

    for (const [name, value] of Object.entries({ webhook: createTestWebhook(), ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }

    fixture.detectChanges();

    return { fixture, rotated };
  };

  it('keeps the previous secret for a day', () => {
    const { fixture, rotated } = create();

    fixture.debugElement.query(({ name }) => name === 'form').triggerEventHandler('ngSubmit', undefined);

    expect(rotated).toHaveBeenCalledWith(24);
  });

  it.each([
    ['2027-01-03T00:00:00Z', 'The old secret stays valid until'],
    [null, 'The old secret was revoked'],
  ])('shows the new secret and what happens to the old one (%s)', (previousExpiresAt, text) => {
    create({ revealed: { webhookId: 'w1', signingSecret: 'whsec_2', previousExpiresAt } });

    expect(document.body.textContent).toContain('whsec_2');
    expect(document.body.textContent).toContain(text);
  });

  it('copies the secret', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);

    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { fixture } = create({ revealed: { webhookId: 'w1', signingSecret: 'whsec_2', previousExpiresAt: null } });

    document.body.querySelector<HTMLButtonElement>('[data-testid="webhook-rotate-secret-copy"] button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(writeText).toHaveBeenCalledWith('whsec_2');
    expect(document.body.textContent).toContain('Copied');
  });

  it('shows the error', () => {
    create({ error: 'Not possible' });

    expect(document.body.textContent).toContain('Not possible');
  });
});
