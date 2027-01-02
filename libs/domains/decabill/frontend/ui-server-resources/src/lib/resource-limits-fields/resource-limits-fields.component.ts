import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  LOCALE_ID,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';

import type { HostResources, ResourceLimitsRow } from '../types/resource-limits.types';
import { formatGigabytes, fromLimitsRow, limitsProblems, memoryLimitSum } from '../utils/resource-limits.utils';

/**
 * CPU, memory and process limits per container. Edits the given rows in place and emits `changed`. With `host` it
 * warns when the memory limits add up to more than the server has.
 */
@Component({
  selector: 'decabill-resource-limits-fields',
  imports: [FormsModule, FpcAlertComponent, FpcFormControlComponent, FpcFormFieldComponent],
  templateUrl: './resource-limits-fields.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class ResourceLimitsFieldsComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly idPrefix = input.required<string>();
  readonly rows = input.required<readonly ResourceLimitsRow[]>();
  /** The server; its `limitedMemoryBytes` are the limits of the containers that are not in `rows`. */
  readonly host = input<HostResources | null>(null);
  /** Containers per row (compose projects can run several of one service). */
  readonly replicas = input<Readonly<Record<string, number>>>({});
  readonly showNames = input(true, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly changed = output<void>();

  readonly problemsOf = limitsProblems;
  private readonly revision = signal(0);
  readonly t = {
    cpus: $localize`:@@featureResourceLimits-cpus:CPU cores`,
    memory: $localize`:@@featureResourceLimits-memory:Memory (MB)`,
    pids: $localize`:@@featureResourceLimits-pids:Processes`,
    unlimited: $localize`:@@featureResourceLimits-unlimited:No limit`,
  };

  edited(): void {
    this.revision.update((value) => value + 1);
    this.changed.emit();
  }

  overcommit(): string | null {
    this.revision();

    const host = this.host();

    if (!host) return null;

    const valid = this.rows().filter((row) => limitsProblems(row).length === 0);
    const sum =
      host.limitedMemoryBytes +
      memoryLimitSum(valid.map((row) => ({ ...fromLimitsRow(row), replicas: this.replicas()[row.name] })));

    if (sum <= host.memoryBytes) return null;

    const limits = formatGigabytes(sum, this.locale);
    const total = formatGigabytes(host.memoryBytes, this.locale);

    return $localize`:@@featureResourceLimits-overcommit:The memory limits on this server add up to ${limits}:limits:, it has ${total}:total:. It can run out of memory although every container stays within its limit.`;
  }
}
