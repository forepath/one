import { TestBed } from '@angular/core/testing';
import { WEBAUTHN_CLIENT, WebAuthnClientError } from '@forepath/identity/frontend';

import { IdentitySecondFactorPromptComponent } from './second-factor-prompt.component';

const mocked = {
  isWebAuthnUsable: jest.fn(() => true),
  requestWebAuthnAssertion: jest.fn(),
};

describe('IdentitySecondFactorPromptComponent', () => {
  function create(inputs: Record<string, unknown>) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [IdentitySecondFactorPromptComponent],
      providers: [
        {
          provide: WEBAUTHN_CLIENT,
          useValue: {
            isUsable: mocked.isWebAuthnUsable,
            requestAssertion: mocked.requestWebAuthnAssertion,
            createCredential: jest.fn(),
          },
        },
      ],
    }).overrideComponent(IdentitySecondFactorPromptComponent, { set: { imports: [], template: '' } });

    const fixture = TestBed.createComponent(IdentitySecondFactorPromptComponent);

    for (const [key, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(key, value);
    }

    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mocked.isWebAuthnUsable.mockReturnValue(true);
  });

  it('selects the preferred usable method and offers the others as switches', () => {
    const component = create({ methods: ['webauthn', 'totp'] }).componentInstance;

    expect(component.method()).toBe('webauthn');
    expect(component.otherMethods()).toEqual(['totp']);

    component.code.set('12');
    component.switchTo('totp');
    expect(component.activeMethod()).toBe('totp');
    expect(component.code()).toBe('');
  });

  it('hides WebAuthn where it cannot be used and falls back to the next method', () => {
    mocked.isWebAuthnUsable.mockReturnValue(false);

    const component = create({ methods: ['webauthn', 'totp'] }).componentInstance;

    expect(component.usableMethods()).toEqual(['totp']);
    expect(component.method()).toBe('totp');
    expect(component.webauthnUnavailableHere()).toBe(true);
  });

  it('has no usable method for WebAuthn-only accounts in the desktop apps', () => {
    mocked.isWebAuthnUsable.mockReturnValue(false);

    const component = create({ methods: ['webauthn'] }).componentInstance;

    expect(component.usableMethods()).toEqual([]);
    expect(component.activeMethod()).toBeNull();
  });

  it('emits the assertion of the browser prompt and starts it once per challenge', async () => {
    const options = { challenge: 'c1' };

    mocked.requestWebAuthnAssertion.mockResolvedValue({ id: 'cred' });

    const fixture = create({ methods: ['webauthn'], webauthnOptions: options, autoStart: true });
    const emitted: unknown[] = [];

    fixture.componentInstance.assertion.subscribe((value) => emitted.push(value));
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(mocked.requestWebAuthnAssertion).toHaveBeenCalledTimes(1);
    expect(mocked.requestWebAuthnAssertion).toHaveBeenCalledWith(options);

    expect(emitted).toEqual([{ id: 'cred' }]);

    // The same challenge is not started again on its own; the button retries it.
    fixture.detectChanges();
    await fixture.whenStable();
    expect(mocked.requestWebAuthnAssertion).toHaveBeenCalledTimes(1);

    await fixture.componentInstance.useSecurityKey();
    expect(emitted).toHaveLength(2);
    expect(mocked.requestWebAuthnAssertion).toHaveBeenCalledTimes(2);
  });

  it('shows a message when the prompt is cancelled', async () => {
    mocked.requestWebAuthnAssertion.mockRejectedValue(new WebAuthnClientError('cancelled', 'x'));

    const component = create({ methods: ['webauthn'], webauthnOptions: { challenge: 'c' } }).componentInstance;

    await component.useSecurityKey();
    expect(component.promptError()).toContain('cancelled');
    expect(component.prompting()).toBe(false);
  });
});
