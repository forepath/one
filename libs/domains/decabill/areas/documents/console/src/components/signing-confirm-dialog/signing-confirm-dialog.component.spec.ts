import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { DocumentSigningFacade } from '../../state/document-signing/document-signing.facade';

import { SigningConfirmDialogComponent } from './signing-confirm-dialog.component';

describe('SigningConfirmDialogComponent', () => {
  const target = { kind: 'customer', documentId: 'd1' };
  const confirm = jest.fn();
  const requestCode = jest.fn();

  function create({ usesEmailCode = false, challenge = null as unknown } = {}) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DocumentSigningFacade,
          useValue: {
            requestingCode$: of(false),
            confirming$: of(false),
            secondFactorChallenge$: of(challenge),
            error$: of(null),
            message$: of(null),
            confirm,
            requestCode,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SigningConfirmDialogComponent);

    fixture.componentRef.setInput('open', false);
    fixture.componentRef.setInput('target', target);
    fixture.componentRef.setInput('email', 'ada@example.com');
    fixture.componentRef.setInput('usesEmailCode', usesEmailCode);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => jest.clearAllMocks());

  it('asks accounts for their password', () => {
    const { componentInstance: dialog } = create();

    dialog.submitConfirmation();
    expect(confirm).not.toHaveBeenCalled();

    dialog.password.set('secret');
    dialog.submitConfirmation();
    expect(confirm).toHaveBeenCalledWith(target, { currentPassword: 'secret' });
  });

  it('sends the second factor only when it is complete', () => {
    const { componentInstance: dialog } = create({ challenge: { methods: ['totp'] } });

    dialog.password.set('secret');
    dialog.secondFactorMethod.set('totp');
    dialog.secondFactorCode.set('12');
    dialog.submitConfirmation();
    expect(confirm).not.toHaveBeenCalled();

    dialog.secondFactorCode.set('123456');
    dialog.submitConfirmation();
    expect(confirm).toHaveBeenCalledWith(target, { currentPassword: 'secret', code: '123456', method: 'totp' });
    expect(dialog.secondFactorCode()).toBe('');
  });

  it('takes a security key', () => {
    const { componentInstance: dialog } = create();
    const webauthn = { id: 'key' } as never;

    dialog.password.set('secret');
    dialog.onAssertion(webauthn);
    expect(confirm).toHaveBeenCalledWith(target, { currentPassword: 'secret', method: 'webauthn', webauthn });
  });

  it('takes the emailed code without spaces and in capital letters', () => {
    const { componentInstance: dialog } = create({ usesEmailCode: true });

    dialog.emailCode.set('ab1');
    dialog.submitConfirmation();
    expect(confirm).not.toHaveBeenCalled();

    dialog.emailCode.set('ab1 2cd');
    dialog.submitConfirmation();
    expect(confirm).toHaveBeenCalledWith(target, { code: 'AB12CD' });

    dialog.requestCode();
    expect(requestCode).toHaveBeenCalledWith(target);
  });

  it('starts with empty fields every time', () => {
    const fixture = create();

    fixture.componentInstance.password.set('secret');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    expect(fixture.componentInstance.password()).toBe('');
  });
});
