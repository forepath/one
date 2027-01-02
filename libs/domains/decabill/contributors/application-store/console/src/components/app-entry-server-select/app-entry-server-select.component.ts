import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

import { entryProblemLabels } from '../../labels/app-store-swarms.labels';
import type { AppStoreEntryOption } from '../../types/application-store.types';

/** Servers of a swarm that web addresses can lead to; those that cannot are shown with the reason. */
@Component({
  selector: 'decabill-app-entry-server-select',
  imports: [FormsModule, FpcFormControlComponent, FpcFormFieldComponent],
  templateUrl: './app-entry-server-select.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppEntryServerSelectComponent {
  readonly options = input.required<readonly AppStoreEntryOption[]>();
  /** Item id; empty: none. */
  readonly selected = model('');
  /** No server is a choice as well. */
  readonly allowNone = input(false);
  readonly disabled = input(false);
  readonly controlId = input('appEntryServer');

  readonly problems = entryProblemLabels();
  readonly t = {
    label: $localize`:@@application-store-entryServer:Entry server`,
    hint: $localize`:@@application-store-entryServerHint:Needs the Application Store and a public IPv4 address.`,
    choose: $localize`:@@application-store-entryChoose:Choose a server`,
    none: $localize`:@@application-store-entryNone:No entry server`,
  };
}
