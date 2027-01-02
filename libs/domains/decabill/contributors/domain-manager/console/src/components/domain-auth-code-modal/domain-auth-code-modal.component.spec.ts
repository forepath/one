import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SecondFactorMethod } from '@forepath/decabill/frontend/util-contributor-host';
import { of, throwError } from 'rxjs';

import { DOMAIN, findByTestId, provideDomainManagerTesting } from '../../testing/domain-manager.testing';

import { DomainAuthCodeModalComponent } from './domain-auth-code-modal.component';

/** Stands for the prompt of the console. */
@Component({
  selector: 'decabill-test-second-factor-prompt',
  template: '<span data-testid="second-factor">{{ methods().join() }}</span>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SecondFactorPromptStubComponent {
  readonly idPrefix = input('');
  readonly methods = input<SecondFactorMethod[]>([]);
  readonly webauthnOptions = input<object | null>(null);
  readonly autoStart = input(false);
  readonly disabled = input(false);
  readonly method = model<SecondFactorMethod | null>(null);
  readonly code = model('');
  readonly assertion = output<object>();
}

describe('DomainAuthCodeModalComponent', () => {
  const challenge = { code: 'STEP_UP_2FA_REQUIRED', method: 'totp', methods: ['totp'], webauthn: null };
  let domains: { revealAuthCode: jest.Mock };
  let clipboard: { copy: jest.Mock };

  function create() {
    const fixture = TestBed.createComponent(DomainAuthCodeModalComponent);

    fixture.componentRef.setInput('domain', DOMAIN);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    domains = { revealAuthCode: jest.fn(() => of({ authCode: 'secret' })) };
    clipboard = { copy: jest.fn() };
    TestBed.configureTestingModule({
      imports: [DomainAuthCodeModalComponent],
      providers: provideDomainManagerTesting({
        domains,
        clipboard,
        secondFactor: { component: SecondFactorPromptStubComponent },
      }),
    });
  });

  it('shows the code after the password and forgets everything when it closes', () => {
    const fixture = create();
    const modal = fixture.componentInstance;

    modal.password.set('pass');
    modal.submit();
    fixture.detectChanges();
    expect(domains.revealAuthCode).toHaveBeenCalledWith('d1', { currentPassword: 'pass' });
    expect(findByTestId(fixture, 'domain-auth-code-value')?.textContent).toBe('secret');
    expect(modal.password()).toBe('');
    modal.copy();
    expect(clipboard.copy).toHaveBeenCalledWith('secret');

    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    expect(modal.authCode()).toBeNull();
  });

  it('asks for the second factor without showing that as an error, then reports a wrong code', () => {
    const fixture = create();
    const modal = fixture.componentInstance;

    domains.revealAuthCode.mockReturnValue(throwError(() => ({ message: 'Wrong code', challenge })));
    modal.submit();
    fixture.detectChanges();
    expect(modal.error()).toBeNull();
    expect(findByTestId(fixture, 'second-factor')?.textContent).toBe('totp');

    modal.method.set('totp');
    modal.code.set('12');
    modal.submit();
    expect(domains.revealAuthCode).toHaveBeenCalledTimes(1);
    modal.code.set('abc123');
    modal.submit();
    expect(domains.revealAuthCode).toHaveBeenLastCalledWith('d1', {
      method: 'totp',
      code: 'ABC123',
      currentPassword: undefined,
    });
    expect([modal.error(), modal.code()]).toEqual(['Wrong code', '']);
  });

  it('takes the answer of a security key', () => {
    create().componentInstance.onAssertion({ id: 'key' });
    expect(domains.revealAuthCode).toHaveBeenCalledWith('d1', {
      method: 'webauthn',
      webauthn: { id: 'key' },
      currentPassword: undefined,
    });
  });
});
