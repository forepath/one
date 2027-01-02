import { TestBed } from '@angular/core/testing';

import { WebhookSecretComponent } from './webhook-secret.component';

describe('WebhookSecretComponent', () => {
  it('shows the secret', () => {
    const fixture = TestBed.createComponent(WebhookSecretComponent);

    fixture.componentRef.setInput('secret', 'whsec_1');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('whsec_1');
  });
});
