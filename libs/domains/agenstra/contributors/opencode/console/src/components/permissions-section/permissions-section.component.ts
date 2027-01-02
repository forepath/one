import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { PERMISSION_EFFECTS, POLICY_ACTIONS, POLICY_EFFECTS } from '../../constants/editor.constants';
import { AccessRulesComponent } from '../access-rules/access-rules.component';
import { DraftStore } from '../configuration-editor/draft.store';
import { ValuesStore } from '../configuration-editor/values.store';
import { LockHeadingComponent } from '../lock-heading/lock-heading.component';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Permissions, policies and limits for the output of tools. */
@Component({
  selector: 'opencode-permissions-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [AccessRulesComponent, FormsModule, FpcFormControlComponent, LockHeadingComponent, SettingsRowComponent],
  templateUrl: './permissions-section.component.html',
})
export class PermissionsSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly values = inject(ValuesStore);
  protected readonly newPermission = { action: 'bash', resource: '*', effect: 'ask' };
  protected readonly newPolicy = { effect: 'deny', action: 'provider.use', resource: '*' };
  protected readonly permissionEffects = PERMISSION_EFFECTS;
  protected readonly policyEffects = POLICY_EFFECTS;
  protected readonly policyActions = POLICY_ACTIONS;
}
