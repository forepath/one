import { formatNumber } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID } from '@angular/core';
import { formatBytes, formatPercent } from '@forepath/decabill/frontend/ui-server-resources';

import { limitText } from '../../labels/container-resources.labels';
import type { ContainerManagerContainer } from '../../types/container-manager.types';

/** What a container uses at the moment, next to its limits. */
@Component({
  selector: 'decabill-container-usage',
  imports: [],
  templateUrl: './container-usage.component.html',
  styleUrl: './container-usage.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContainerUsageComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly container = input.required<ContainerManagerContainer>();

  protected readonly formatBytes = formatBytes;
  protected readonly formatPercent = formatPercent;
  protected readonly cpuLimit = computed(() => {
    const cpus = this.container().limits?.cpus;

    return limitText(cpus == null ? null : formatNumber(cpus, this.locale, '1.0-2'));
  });
  protected readonly memoryLimit = computed(() => {
    const bytes = this.container().limits?.memoryBytes;

    return limitText(bytes == null ? null : formatBytes(bytes));
  });
  protected readonly pidsLimit = computed(() => {
    const pids = this.container().limits?.pids;

    return limitText(pids == null ? null : String(pids));
  });
}
