import { ChangeDetectionStrategy, Component, booleanAttribute, input, output } from '@angular/core';
import { FpcFormTextDirective } from '@forepath/shared/frontend/ui-components';

let nextSettingsRowId = 0;

@Component({
  selector: 'agenstra-agent-config-settings-row',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcFormTextDirective],
  templateUrl: './settings-row.component.html',
  styleUrl: './settings-row.component.scss',
})
export class AgentConfigSettingsRowComponent {
  readonly title = input.required<string>();
  /**
   * Id of the row's single control: the title then renders as its `<label>` (the visible title names the control).
   * Without it the title names the control area as a group (rows with several or unnamed controls).
   */
  readonly forId = input<string | null>(null);
  protected readonly titleId = `agent-config-settings-row-title-${++nextSettingsRowId}`;
  readonly description = input<string | null>(null);
  /** True when this row's value differs from the last loaded/saved baseline. */
  readonly dirty = input(false, { transform: booleanAttribute });
  /** When true, show a lock indicator (toggle or read-only). */
  readonly lockable = input(false, { transform: booleanAttribute });
  /** Whether this path is locked. */
  readonly locked = input(false, { transform: booleanAttribute });
  /** When false, the lock icon is display-only (higher-layer lock). */
  readonly lockInteractive = input(true, { transform: booleanAttribute });
  readonly lockChange = output<boolean>();

  lockLabel(): string {
    return $localize`:@@featureAgentConfig-lockSetting:Lock for lower layers`;
  }

  unlockLabel(): string {
    return $localize`:@@featureAgentConfig-unlockSetting:Unlock for lower layers`;
  }

  lockedLabel(): string {
    return this.locked()
      ? $localize`:@@featureAgentConfig-lockedByHigherLayer:Locked by a higher layer`
      : $localize`:@@featureAgentConfig-unlockedInherited:Not locked by a higher layer`;
  }

  onToggleLock(): void {
    if (!this.lockInteractive()) {
      return;
    }

    this.lockChange.emit(!this.locked());
  }
}
