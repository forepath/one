import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  model,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PublicPlanBuilderService, type PublicApplication } from '@forepath/decabill/frontend/data-access-portal';
import {
  FPC_CHECK_PICKER_LABELS,
  FpcCheckPickerComponent,
  FpcCheckPickerRowDirective,
  type FpcCheckPickerItem,
  type FpcCheckPickerLabels,
} from '@forepath/shared/frontend/ui-components';
import { catchError, of } from 'rxjs';

const PICKER_LABELS: FpcCheckPickerLabels = {
  searchPlaceholder: $localize`:@@featureSpirde-apps-search:Search applications`,
  noMatches: $localize`:@@featureSpirde-apps-none:No application matches your search.`,
  selectAll: $localize`:@@featureSpirde-picker-all:Select all shown applications`,
  selectedCount: (selected, total) =>
    $localize`:@@featureSpirde-picker-count:${selected}:SELECTED: of ${total}:TOTAL: selected`,
};

/**
 * Applications of the public catalog a visitor plans to run. It only helps to pick the right server size: the
 * applications are installed in the portal later. Without a public catalog nothing is shown.
 */
@Component({
  selector: 'framework-spirde-app-picker',
  standalone: true,
  imports: [FpcCheckPickerComponent, FpcCheckPickerRowDirective],
  providers: [{ provide: FPC_CHECK_PICKER_LABELS, useValue: PICKER_LABELS }],
  templateUrl: './app-picker.component.html',
  styleUrl: './app-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeAppPickerComponent {
  private readonly locale = inject(LOCALE_ID);

  /** Names of the chosen applications. */
  readonly selected = model<string[]>([]);
  /** Size of the chosen server; null when it is not known (own cloud account). */
  readonly server = input<{ memory: number; disk: number } | null>(null);

  readonly apps = signal<readonly PublicApplication[]>([]);

  readonly items = computed<FpcCheckPickerItem[]>(() =>
    this.apps().map((app) => ({
      id: app.name,
      label: this.text(app.title),
      hint: this.text(app.summary),
      keywords: app.categories.join(' '),
    })),
  );

  /** Logo and memory need per application name. */
  readonly details = computed(
    () =>
      new Map(
        this.apps().map((app) => [
          app.name,
          { icon: app.icon, memory: app.minMemoryMb ? this.fromMemory(app.minMemoryMb) : null },
        ]),
      ),
  );

  /** Sum of what the chosen applications ask for at least. */
  readonly needs = computed(() => {
    const chosen = this.apps().filter((app) => this.selected().includes(app.name));

    return {
      memory: chosen.reduce((sum, app) => sum + (app.minMemoryMb ?? 0), 0) / 1024,
      disk: chosen.reduce((sum, app) => sum + (app.minDiskGb ?? 0), 0),
    };
  });

  readonly tooSmall = computed(() => {
    const server = this.server();
    const { memory, disk } = this.needs();

    return !!server && (memory > server.memory || disk > server.disk);
  });

  readonly sizeText = computed(() => {
    const memory = this.amount(this.needs().memory);
    const disk = this.amount(this.needs().disk);

    if (this.tooSmall()) {
      return $localize`:@@featureSpirde-picker-small:These applications need at least ${memory}:MEMORY: GB RAM and ${disk}:DISK: GB of disk space. Please choose a larger server.`;
    }

    return this.server()
      ? $localize`:@@featureSpirde-picker-fits:These applications need at least ${memory}:MEMORY: GB RAM and ${disk}:DISK: GB of disk space. Your server is large enough.`
      : $localize`:@@featureSpirde-picker-needs:These applications need at least ${memory}:MEMORY: GB RAM and ${disk}:DISK: GB of disk space.`;
  });

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }

    inject(PublicPlanBuilderService)
      .listApplications()
      .pipe(
        // Only a planning aid: without the list the builder works as before.
        catchError(() => of([])),
        takeUntilDestroyed(),
      )
      .subscribe((apps) => this.apps.set(apps));
  }

  private text(value: { en: string; de?: string }): string {
    return (this.locale.startsWith('de') && value.de) || value.en;
  }

  private fromMemory(megabytes: number): string {
    return $localize`:@@featureSpirde-picker-from:from ${this.amount(megabytes / 1024)}:MEMORY: GB RAM`;
  }

  private amount(value: number): string {
    return new Intl.NumberFormat(this.locale, { maximumFractionDigits: 1 }).format(value);
  }
}
