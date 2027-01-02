import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { SettingStateView } from '@forepath/settings-api';
import { FpcBadgeComponent, type FpcBadgeTone, FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

import type { SettingDraft } from '../../types/setting-change.types';
import { isChanged, isOutdated, toShownValue } from '../../utils/setting-draft.utils';
import { toInheritedText, toSourceText } from '../../utils/setting-text.utils';
import { SettingControlComponent } from '../setting-control/setting-control.component';

/** One setting with its field. */
@Component({
  selector: 'shared-setting-row',
  imports: [FpcBadgeComponent, FpcButtonComponent, SettingControlComponent],
  templateUrl: './setting-row.component.html',
  styleUrl: './setting-row.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingRowComponent {
  readonly setting = input.required<SettingStateView>();
  readonly label = input<SettingLabel | null>(null);
  /** How a value of the shown level is called. */
  readonly ownSource = input.required<string>();
  readonly draft = input<SettingDraft | null>(null);
  readonly isPending = input(false);
  readonly error = input<string | null>(null);
  readonly edited = output<string>();
  readonly refused = output<string>();
  readonly saved = output<void>();
  readonly discarded = output<void>();
  readonly removed = output<void>();

  protected readonly title = computed(() => this.label()?.title ?? this.setting().title ?? this.setting().key);
  protected readonly description = computed(() => this.label()?.description ?? this.setting().description);
  protected readonly value = computed(() => toShownValue(this.setting(), this.draft()));
  protected readonly isChanged = computed(() => isChanged(this.setting(), this.draft()));
  protected readonly isOutdated = computed(() => isOutdated(this.setting(), this.draft()));
  protected readonly inherited = computed(() => toInheritedText(this.setting()));
  protected readonly source = computed(() =>
    this.setting().hasOverride ? this.ownSource() : toSourceText(this.setting().effectiveSource),
  );
  protected readonly tone = computed<FpcBadgeTone>(() => {
    if (this.setting().hasOverride) return 'primary';

    return this.setting().effectiveSource === 'default' ? 'neutral' : 'info';
  });

  protected save(): void {
    if (this.isChanged() && !this.isPending()) this.saved.emit();
  }
}
