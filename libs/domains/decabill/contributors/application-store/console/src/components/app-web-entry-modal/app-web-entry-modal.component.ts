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
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import {
  entryServerState,
  entryUnreachableText,
  hostnameChangeText,
  settlingEntryText,
} from '../../labels/app-store-swarms.labels';
import { AppInstallationsFacade } from '../../state/app-installations/app-installations.facade';
import type { AppStoreSwarmOverview } from '../../types/application-store.types';
import { AppEntryServerSelectComponent } from '../app-entry-server-select/app-entry-server-select.component';

/** Entry server of a swarm: the web addresses that lead to it, and what a change means for each of them. */
@Component({
  selector: 'decabill-app-web-entry-modal',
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
  private readonly facade = inject(AppInstallationsFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly overview = input.required<AppStoreSwarmOverview>();
  readonly adminMode = input(false);
  readonly saved = output<AppStoreSwarmOverview>();

  readonly t = {
    title: $localize`:@@application-store-entryServer:Entry server`,
    text: $localize`:@@application-store-entryModalText:Web addresses of this swarm lead to one server, which passes the requests on to the applications. While it is down, they are not reachable.`,
    addresses: $localize`:@@application-store-entryAddresses:Web addresses`,
    noAddresses: $localize`:@@application-store-entryNoAddresses:No web address leads to it yet.`,
    save: $localize`:@@application-store-entrySave:Save`,
    saved: $localize`:@@application-store-entrySaved:The entry server was changed.`,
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
    this.facade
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
