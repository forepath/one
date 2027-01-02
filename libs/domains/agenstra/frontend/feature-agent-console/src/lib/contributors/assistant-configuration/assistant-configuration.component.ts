import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  inputBinding,
  type OnInit,
  output,
  outputBinding,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { assistantConfigurationUi } from '@forepath/agenstra/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { ContributorInjectorsService, listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import { CONTRIBUTOR_UIS } from '../contributor-uis.token';

/** Opens the configuration of a workspace or an environment that the assistant brings along. */
@Component({
  selector: 'framework-assistant-configuration',
  templateUrl: './assistant-configuration.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantConfigurationComponent implements OnInit {
  private readonly uis = inject(CONTRIBUTOR_UIS);
  private readonly injectors = inject(ContributorInjectorsService);
  private readonly notify = inject(NotifyService);
  private readonly slot = viewChild.required('dialog', { read: ViewContainerRef });

  readonly clientId = input.required<string>();
  readonly agentId = input<string | null>(null);

  readonly closed = output<void>();
  readonly fileOpened = output<string>();

  ngOnInit(): void {
    void this.openDialog().catch((error: unknown) => {
      this.notify.error(error);
      this.closed.emit();
    });
  }

  private async openDialog(): Promise<void> {
    const [found] = this.uis.flatMap((ui) =>
      listContributions(ui, assistantConfigurationUi).map(({ loadDialog }) => ({ ui, loadDialog })),
    );

    if (!found) {
      this.closed.emit();

      return;
    }

    const [dialog, environmentInjector] = await Promise.all([found.loadDialog(), this.injectors.load(found.ui)]);

    this.slot().createComponent(dialog, {
      environmentInjector,
      bindings: [
        inputBinding('clientId', this.clientId),
        inputBinding('agentId', this.agentId),
        outputBinding<void>('closed', () => this.closed.emit()),
        outputBinding<string>('fileOpened', (path) => this.fileOpened.emit(path)),
      ],
    });
  }
}
