import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AuthService,
  IDENTITY_AUTH_ENVIRONMENT,
  isAllowedConsoleReturnUrl,
  type IdentityAuthEnvironment,
} from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcSectionColumnComponent,
  FpcSectionRowComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';

import { IdentityAuthLegalLinksComponent } from '../../auth-legal-links/auth-legal-links.component';
import { IdentityAuthMarkStackComponent } from '../../auth-mark-stack/auth-mark-stack.component';
import { IdentityAuthMascotComponent } from '../../auth-mascot/auth-mascot.component';
import { IdentityBackupCodesListComponent } from '../backup-codes-list/backup-codes-list.component';

/**
 * Backup codes right after the first sign-in when two-factor authentication is enforced. The user either creates them
 * (for this fresh session, no further proof needed; shown once with copy and download, then confirmed as saved) or
 * skips for now, accepting the risk: the page comes back at the next sign-in until codes exist, and the security
 * settings can create them at any time. Creating later than 10 minutes after sign-in needs the security settings.
 */
@Component({
  selector: 'identity-auth-backup-codes-setup',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcSectionColumnComponent,
    FpcSectionRowComponent,
    FpcSpinnerComponent,
    IdentityAuthLegalLinksComponent,
    IdentityAuthMarkStackComponent,
    IdentityAuthMascotComponent,
    IdentityBackupCodesListComponent,
  ],
  templateUrl: './backup-codes-setup.component.html',
  styleUrl: './backup-codes-setup.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class IdentityBackupCodesSetupComponent {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  readonly productName = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT).productName;

  readonly pageTitle = $localize`:@@featureBackupCodesSetup-title:Save your backup codes`;
  readonly loadingLabel = $localize`:@@featureBackupCodesSetup-loading:Creating backup codes...`;
  readonly alreadySetUpMessage = $localize`:@@featureBackupCodesSetup-alreadySetUp:Your backup codes are already set up. You can create new ones in the security settings.`;
  readonly confirmLabel = $localize`:@@featureBackupCodesSetup-confirm:I saved my backup codes in a safe place`;

  readonly loading = signal(false);
  readonly codes = signal<string[] | null>(null);
  readonly unavailable = signal<string | null>(null);
  readonly saved = signal(false);

  onCreate(): void {
    if (this.loading()) {
      return;
    }

    this.loading.set(true);
    this.authService
      .generateBackupCodes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.loading.set(false);
          this.codes.set(result.codes);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          // Codes exist already or the session is not fresh: managing them needs the security settings' step-up.
          this.unavailable.set(
            error instanceof HttpErrorResponse && error.status === 401
              ? this.alreadySetUpMessage
              : $localize`:@@featureBackupCodesSetup-failed:The backup codes could not be created. You can create them later in the security settings.`,
          );
        },
      });
  }

  /** Skip for now (accepting the risk): continue to the page the sign-in was heading to. */
  onSkip(): void {
    this.onContinue();
  }

  onContinue(): void {
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');

    void this.router.navigateByUrl(isAllowedConsoleReturnUrl(returnUrl) ? returnUrl : '/');
  }

  onOpenSettings(): void {
    void this.router.navigate(['/settings/security']);
  }
}
