import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FpcAlertComponent, FpcButtonComponent, FpcItemCardComponent } from '@forepath/shared/frontend/ui-components';

import { AppEntryServerSelectComponent } from '../app-entry-server-select/app-entry-server-select.component';
import { appStoreErrorMessage, entryProblemLabels, entryUnreachableText } from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type { AppStoreSwarmOverview } from '../application-store.types';

/** Entry server of a swarm inside the install wizard: chosen here when missing, otherwise only shown. */
@Component({
  selector: 'framework-app-entry-server-card',
  standalone: true,
  imports: [AppEntryServerSelectComponent, FpcAlertComponent, FpcButtonComponent, FpcItemCardComponent],
  templateUrl: './app-entry-server-card.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppEntryServerCardComponent {
  private readonly service = inject(ApplicationStoreService);
  private readonly destroyRef = inject(DestroyRef);

  readonly overview = input.required<AppStoreSwarmOverview>();
  readonly adminMode = input(false);
  readonly busy = model(false);
  readonly chosen = output<AppStoreSwarmOverview>();

  readonly t = {
    title: $localize`:@@featureAppStore-entryServer:Entry server`,
    text: $localize`:@@featureAppStore-entryText:Web addresses of this swarm lead to one server, which passes the requests on to the applications. Choose it once; you can change it later on the page of the swarm.`,
    use: $localize`:@@featureAppStore-entryUse:Use this server`,
    noServers: $localize`:@@featureAppStore-entryNoServers:None of the servers can be the entry server. It needs the Application Store and a public IPv4 address.`,
  };
  readonly selected = signal('');
  readonly error = signal<string | null>(null);
  readonly server = computed(() => this.overview().webEntry.servers[0] ?? null);
  readonly possible = computed(() => this.overview().entryOptions.some(({ problem }) => !problem));
  readonly serverText = computed(() => {
    const server = this.server();

    if (!server) return '';

    const name = server.publicIpv4 ? `${server.name} (${server.publicIpv4})` : server.name;

    return $localize`:@@featureAppStore-entryCurrent:Web addresses of this swarm lead to ${name}:server:.`;
  });
  readonly problemText = computed(() => {
    const problem = this.server()?.problem;

    return entryUnreachableText(this.server()) ?? (problem ? entryProblemLabels()[problem] : null);
  });

  use(): void {
    if (!this.selected() || this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    this.service
      .setWebEntry(this.overview().swarm.id, [this.selected()], this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.busy.set(false);
          this.chosen.emit(overview);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }
}
