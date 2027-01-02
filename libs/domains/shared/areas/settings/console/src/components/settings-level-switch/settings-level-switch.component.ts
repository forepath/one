import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type { SettingsOverviewResponse } from '@forepath/settings-api';
import { FpcButtonComponent, FpcModalComponent } from '@forepath/shared/frontend/ui-components';

import type { SettingsTarget } from '../../types/setting-change.types';
import type { SettingsLevelOption } from '../../types/settings-view.types';
import { toLevelId, toLevelOptions } from '../../utils/settings-view.utils';

/** Chooses between the values for all tenants and those of one. Shows nothing without a choice. */
@Component({
  selector: 'shared-settings-level-switch',
  imports: [FpcButtonComponent, FpcModalComponent],
  templateUrl: './settings-level-switch.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsLevelSwitchComponent {
  readonly overview = input.required<SettingsOverviewResponse>();
  readonly selected = output<SettingsTarget>();

  protected readonly isOpen = signal(false);
  protected readonly options = computed(() => toLevelOptions(this.overview()));
  protected readonly activeId = computed(() => toLevelId(this.overview()));
  protected readonly activeLabel = computed(() => this.options().find(({ id }) => id === this.activeId())?.label ?? '');

  protected select({ id, target }: SettingsLevelOption): void {
    this.isOpen.set(false);

    if (id !== this.activeId()) this.selected.emit(target);
  }
}
