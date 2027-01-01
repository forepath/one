import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { AppEntryServerSelectComponent } from '../app-entry-server-select/app-entry-server-select.component';
import {
  appStoreErrorMessage,
  entryServerState,
  entryUnreachableText,
  hostnameChangeText,
  settlingEntryText,
} from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type { AppStoreSwarmOverview } from '../application-store.types';

/** Entry server of a swarm: the web addresses that lead to it, and what a change means for each of them. */
@Component({
  selector: 'framework-app-web-entry-modal',
  standalone: true,
  imports: [
    AppEntryServerSelectComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './app-web-entry-modal.component.html',
  styleUrl: './app-web-entry-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppWebEntryModalComponent {
  private readonly service = inject(ApplicationStoreService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly overview = input.required<AppStoreSwarmOverview>();
  readonly adminMode = input(false);
  readonly saved = output<AppStoreSwarmOverview>();

  readonly t = {
    title: $localize`:@@featureAppStore-entryServer:Entry server`,
    text: $localize`:@@featureAppStore-entryModalText:Web addresses of this swarm lead to one server, which passes the requests on to the applications. While it is down, they are not reachable.`,
    addresses: $localize`:@@featureAppStore-entryAddresses:Web addresses`,
    noAddresses: $localize`:@@featureAppStore-entryNoAddresses:No web address leads to it yet.`,
    save: $localize`:@@featureAppStore-entrySave:Save`,
    saved: $localize`:@@featureAppStore-entrySaved:The entry server was changed.`,
  };
  readonly changeText = hostnameChangeText;
  readonly selected = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly current = computed(() => this.overview().webEntry.servers[0]?.itemId ?? '');
  readonly state = computed(() => {
    const [server] = this.overview().webEntry.servers;

    return server ? entryServerState(server) : null;
  });
  readonly entryDown = computed(() => entryUnreachableText(this.overview().webEntry.servers[0] ?? null));
  readonly settling = computed(() => settlingEntryText(this.overview()));
  readonly hostnames = computed(() => this.overview().webEntry.hostnames);
  readonly changes = computed(() => this.selected() !== this.current());
  /** The current server stays in the list when it is gone or left the swarm. */
  readonly options = computed(() => {
    const { entryOptions, webEntry } = this.overview();
    const missing = webEntry.servers.filter(({ itemId }) => !entryOptions.some((option) => option.itemId === itemId));

    return [
      ...missing.map(({ subscriptionId, itemId, name, problem }) => ({ subscriptionId, itemId, name, problem })),
      ...entryOptions,
    ];
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => {
        this.selected.set(this.current());
        this.error.set(null);
      });
    });
  }

  save(): void {
    if (!this.changes() || this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    this.service
      .setWebEntry(this.overview().swarm.id, this.selected() ? [this.selected()] : [], this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.busy.set(false);
          this.notify.success(this.t.saved);
          this.saved.emit(overview);
          this.open.set(false);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }
}
