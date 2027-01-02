import { ChangeDetectionStrategy, Component, booleanAttribute, computed, inject, input } from '@angular/core';
import { FpcFormTextDirective } from '@forepath/shared/frontend/ui-components';

import { DraftStore } from '../configuration-editor/draft.store';
import { LocksStore } from '../configuration-editor/locks.store';

let nextRowId = 0;

/**
 * One setting with its title. With a `path` the row knows by itself whether the value changed and whether it is
 * locked, and offers the lock for the levels below.
 */
@Component({
  selector: 'opencode-settings-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcFormTextDirective],
  templateUrl: './settings-row.component.html',
  styleUrl: './settings-row.component.scss',
})
export class SettingsRowComponent {
  readonly title = input.required<string>();
  /**
   * Id of the row's single control: the title is its `<label>`. Without it the title names the control area as a
   * group (rows with several or unnamed controls).
   */
  readonly forId = input<string | null>(null);
  readonly description = input<string | null>(null);
  /** Path of the setting in the configuration, like `mcp.timeout.startup`. */
  readonly path = input<string | null>(null);
  /** What the lock is about, where it is not the path itself. */
  readonly pointer = input<string | null>(null);
  /** Whether the value changed, for rows without a path. */
  readonly dirty = input(false, { transform: booleanAttribute });
  protected readonly locks = inject(LocksStore);
  protected readonly titleId = `agent-config-settings-row-title-${++nextRowId}`;
  protected readonly lockPointer = computed(() => {
    const path = this.path();

    return this.pointer() ?? (path ? `/${path.replaceAll('.', '/')}` : null);
  });
  protected readonly changed = computed(() => {
    const path = this.path();

    return path ? this.draft.isConfigPathDirty(path) : this.dirty();
  });
  protected readonly locked = computed(() => {
    const pointer = this.lockPointer();

    return !!pointer && this.draft.isLocked(pointer);
  });
  private readonly draft = inject(DraftStore);

  protected lockLabel(): string {
    return this.locked()
      ? $localize`:@@opencode-unlockSetting:Unlock for lower layers`
      : $localize`:@@opencode-lockSetting:Lock for lower layers`;
  }

  protected inheritedLockLabel(): string {
    return this.locked()
      ? $localize`:@@opencode-lockedByHigherLayer:Locked by a higher layer`
      : $localize`:@@opencode-unlockedInherited:Not locked by a higher layer`;
  }
}
