import { ChangeDetectionStrategy, Component, inject, input, model } from '@angular/core';
import { type ClientResponseDto, ClientsService } from '@forepath/agenstra/frontend/data-access-agent-console';
import {
  FpcRecordOptionDirective,
  FpcRecordSelectComponent,
  type FpcRecordSource,
} from '@forepath/shared/frontend/ui-components';

const SUGGESTION_LIMIT = 20;

/** Selection of a workspace. */
@Component({
  selector: 'framework-client-select',
  standalone: true,
  imports: [FpcRecordOptionDirective, FpcRecordSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './client-select.component.html',
})
export class ClientSelectComponent {
  private readonly service = inject(ClientsService);

  /** Workspaces that the page has already loaded, for the name of the chosen one. */
  readonly clients = input<readonly ClientResponseDto[]>([]);
  readonly selectedClientId = model('');
  readonly disabled = input(false);
  readonly inputId = input('clientSelect');
  readonly placeholder = input($localize`:@@featureClientSelect-placeholder:Search workspaces`);

  protected readonly source: FpcRecordSource<ClientResponseDto> = {
    search: (search) => this.service.listClients({ search, limit: SUGGESTION_LIMIT }),
    id: ({ id }) => id,
    label: ({ name }) => name,
  };
}
