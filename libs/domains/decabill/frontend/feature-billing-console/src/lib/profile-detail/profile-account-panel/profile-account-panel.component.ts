import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { AccountSecuritySummary } from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade, getUserRoleLabel } from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcEmptyStateComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';

/**
 * Account behind a customer or employee profile: login, role, state, email, second factors, sessions, failed sign-ins.
 * The actions sit in the panel header (`framework-profile-account-actions`); their results are shown here.
 */
@Component({
  selector: 'framework-profile-account-panel',
  standalone: true,
  imports: [
    DatePipe,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcEmptyStateComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-account-panel.component.html',
})
export class ProfileAccountPanelComponent {
  private readonly authFacade = inject(AuthenticationFacade);

  readonly account = input<AccountSecuritySummary | null>(null);
  /** Result messages of the header actions (`framework-profile-account-actions`). */
  readonly notice = model<string | null>(null);
  readonly error = model<string | null>(null);

  private readonly currentUser = toSignal(this.authFacade.user$, { initialValue: null });
  readonly isSelf = computed(() => !!this.account() && this.currentUser()?.id === this.account()?.userId);

  readonly items = computed<FpcKeyValueItem[]>(() => {
    const account = this.account();

    if (!account) return [];

    return [
      { key: 'email', label: $localize`:@@featureProfileAccount-email:Login email`, value: account.email },
      { key: 'role', label: $localize`:@@featureProfileAccount-role:Role`, value: getUserRoleLabel(account.role) },
      { key: 'state', label: $localize`:@@featureProfileAccount-state:State` },
      { key: 'emailConfirmed', label: $localize`:@@featureProfileAccount-emailConfirmed:Email` },
      { key: 'twoFactor', label: $localize`:@@featureProfileAccount-twoFactor:Two-factor authentication` },
      {
        key: 'sessions',
        label: $localize`:@@featureProfileAccount-sessions:Active sessions`,
        value: account.activeSessionCount,
      },
      { key: 'lastActivity', label: $localize`:@@featureProfileAccount-lastActivity:Last activity` },
      { key: 'failedSignIns', label: $localize`:@@featureProfileAccount-failedSignIns:Failed sign-ins` },
      { key: 'createdAt', label: $localize`:@@featureProfileAccount-createdAt:Registered` },
    ];
  });
}
