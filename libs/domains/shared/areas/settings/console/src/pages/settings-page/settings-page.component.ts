import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SETTINGS_AREA, type SettingStateView } from '@forepath/settings-api';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConflictDialogComponent,
  type FpcConflictRow,
  FpcEmptyStateComponent,
  FpcPageHeaderComponent,
  FpcSearchFieldComponent,
  FpcSpinnerComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';
import { SETTINGS_LABELS } from '@forepath/shared/frontend/util-contributor-ui';
import { liveReload } from '@forepath/shared/frontend/util-live';

import { SettingRowComponent } from '../../components/setting-row/setting-row.component';
import { SettingsLevelSwitchComponent } from '../../components/settings-level-switch/settings-level-switch.component';
import { SettingsFacade } from '../../state/settings/settings.facade';
import type { SettingsTarget } from '../../types/setting-change.types';
import { toSourceText, toValueText } from '../../utils/setting-text.utils';
import { toCategories } from '../../utils/settings-view.utils';

@Component({
  selector: 'shared-settings-page',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConflictDialogComponent,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    FpcSearchFieldComponent,
    FpcSpinnerComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    SettingRowComponent,
    SettingsLevelSwitchComponent,
  ],
  templateUrl: './settings-page.component.html',
  styleUrl: './settings-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPageComponent {
  protected readonly facade = inject(SettingsFacade);
  protected readonly labels = inject(SETTINGS_LABELS);

  protected readonly title = $localize`:@@featureSettings-title:Settings`;
  protected readonly search = signal('');
  protected readonly chosenCategory = signal<string | null>(null);
  protected readonly categories = computed(() => toCategories(this.facade.overview(), this.labels, this.search()));
  /** The first one, as long as the chosen one has nothing to show. */
  protected readonly activeCategory = computed(() => {
    const categories = this.categories();
    const chosen = categories.find(({ id }) => id === this.chosenCategory()) ?? categories[0];

    return chosen?.id ?? null;
  });
  protected readonly ownSource = computed(() => {
    const overview = this.facade.overview();

    return overview?.homeTenantId
      ? toSourceText(overview.level)
      : $localize`:@@featureSettings-sourceOverride:Override`;
  });
  protected readonly conflictRows = computed<FpcConflictRow[] | null>(() => {
    const conflict = this.facade.conflict();
    const setting = this.facade.overview()?.settings.find(({ key }) => key === conflict?.key);

    if (!conflict || !setting) return null;

    const label = this.labels.settings[setting.key];

    return [
      {
        field: setting.key,
        label: label?.title ?? setting.title ?? setting.key,
        mine:
          conflict.value === null
            ? $localize`:@@featureSettings-reset:Reset to default`
            : toValueText(setting, conflict.value, label),
        current: toValueText(setting, setting.value, label),
        isMine: true,
      },
    ];
  });

  constructor() {
    this.facade.load(null);
    liveReload(SETTINGS_AREA, () => this.facade.refresh());
  }

  /** Shows the saved values, without what was typed. */
  protected reload(): void {
    this.facade.load(this.target());
  }

  protected edit({ key, version }: SettingStateView, value: string): void {
    this.facade.edit(key, { value, version: this.facade.drafts()[key]?.version ?? version });
  }

  protected save({ key }: SettingStateView): void {
    const draft = this.facade.drafts()[key];
    const target = this.target();

    if (draft && target) this.facade.save({ key, ...draft, target });
  }

  protected remove({ key, version }: SettingStateView): void {
    const target = this.target();

    if (target) this.facade.save({ key, value: null, version, target });
  }

  /** The input goes on top of the saved value and can be saved now. There is no input to go on with for a removal. */
  protected applyMine(): void {
    const conflict = this.facade.conflict();
    const setting = this.facade.overview()?.settings.find(({ key }) => key === conflict?.key);

    this.facade.closeConflict();

    if (!conflict || !setting) return;

    if (conflict.value === null) this.remove(setting);
    else this.facade.edit(setting.key, { value: conflict.value, version: setting.version });
  }

  protected discardMine(): void {
    const key = this.facade.conflict()?.key;

    this.facade.closeConflict();

    if (key) this.facade.discard(key);
  }

  private target(): SettingsTarget | null {
    const overview = this.facade.overview();

    return overview && { level: overview.level, tenantId: overview.tenantId };
  }
}
