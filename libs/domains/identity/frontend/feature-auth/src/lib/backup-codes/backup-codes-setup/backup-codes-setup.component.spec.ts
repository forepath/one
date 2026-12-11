import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { AuthService, createMockIdentityAuthEnvironment, IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import { of, throwError } from 'rxjs';

import { backupCodesFileText } from '../backup-codes-list/backup-codes-list.component';

import { IdentityBackupCodesSetupComponent } from './backup-codes-setup.component';

describe('IdentityBackupCodesSetupComponent', () => {
  let authService: { generateBackupCodes: jest.Mock };
  let router: { navigateByUrl: jest.Mock; navigate: jest.Mock };

  function create(query: Record<string, string> = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [IdentityBackupCodesSetupComponent],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        {
          provide: IDENTITY_AUTH_ENVIRONMENT,
          useValue: createMockIdentityAuthEnvironment({ authentication: { type: 'users' } }),
        },
      ],
    }).overrideComponent(IdentityBackupCodesSetupComponent, { set: { imports: [], template: '' } });

    const fixture = TestBed.createComponent(IdentityBackupCodesSetupComponent);

    fixture.detectChanges();

    return fixture.componentInstance;
  }

  beforeEach(() => {
    authService = { generateBackupCodes: jest.fn() };
    router = { navigateByUrl: jest.fn().mockResolvedValue(true), navigate: jest.fn().mockResolvedValue(true) };
  });

  it('creates the codes for the fresh session without a password and continues to the return URL', () => {
    authService.generateBackupCodes.mockReturnValue(of({ codes: ['AAAAA-BBBBB'], generatedAt: 'x', remaining: 10 }));

    const component = create({ returnUrl: '/invoices' });

    expect(authService.generateBackupCodes).not.toHaveBeenCalled();
    component.onCreate();
    expect(authService.generateBackupCodes).toHaveBeenCalledWith();
    expect(component.codes()).toEqual(['AAAAA-BBBBB']);
    component.onContinue();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/invoices');
  });

  it('points to the security settings when codes exist or the session is not fresh', () => {
    authService.generateBackupCodes.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 401, error: { code: 'STEP_UP_REQUIRED' } })),
    );

    const component = create({ returnUrl: '//evil.example.com' });

    component.onCreate();
    expect(component.codes()).toBeNull();
    expect(component.unavailable()).toContain('already set up');
    component.onContinue();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('can be skipped for now (risk accepted), continuing to the return URL without creating codes', () => {
    const component = create({ returnUrl: '/shop' });

    component.onSkip();
    expect(authService.generateBackupCodes).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/shop');
  });

  it('writes one code per line into the download', () => {
    const text = backupCodesFileText(['AAAAA-BBBBB', 'CCCCC-DDDDD'], 'Acme', new Date('2026-12-10T00:00:00.000Z'));

    expect(text).toContain('Acme backup codes');
    expect(text.split('\n')).toEqual(expect.arrayContaining(['AAAAA-BBBBB', 'CCCCC-DDDDD']));
  });
});
