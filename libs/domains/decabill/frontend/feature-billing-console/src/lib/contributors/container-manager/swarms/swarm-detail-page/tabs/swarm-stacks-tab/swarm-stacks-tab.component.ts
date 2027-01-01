import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { ComposeDraftHandoffService } from '../../../../../compose-draft-handoff.service';
import { ComposeFileFieldsComponent } from '../../../../compose-file-fields/compose-file-fields.component';
import {
  ContainerLimitsModalComponent,
  type ContainerLimitsTarget,
} from '../../../../container-limits-modal/container-limits-modal.component';
import { volumePinText } from '../../../container-swarm-volumes.labels';
import type { SwarmStackVolume, SwarmStackVolumeChoice } from '../../../container-swarm-volumes.types';
import {
  containersErrorMessage,
  hintText,
  ownedText,
  stackState,
  stoppedServicesText,
} from '../../../container-swarms.labels';
import { ContainerSwarmsService } from '../../../container-swarms.service';
import type { SwarmDetail, SwarmStack, SwarmStackDetail } from '../../../container-swarms.types';
import { SwarmActionRunner } from '../../../swarm-action-runner';
import {
  openStackVolumes,
  SwarmStackVolumesModalComponent,
} from '../../../swarm-stack-volumes-modal/swarm-stack-volumes-modal.component';

const NEW_STACK_TEMPLATE = `services:
  web:
    image: nginx:alpine
    ports:
      - "8080:80"
    deploy:
      replicas: 2
`;

/** Compose stacks of a swarm. They can be prepared before the swarm runs and are deployed once it does. */
@Component({
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'framework-swarm-stacks-tab',
  standalone: true,
  imports: [
    ComposeFileFieldsComponent,
    ContainerLimitsModalComponent,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
    SwarmStackVolumesModalComponent,
  ],
  providers: [SwarmActionRunner],
  templateUrl: './swarm-stacks-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmStacksTabComponent implements OnInit {
  private readonly service = inject(ContainerSwarmsService);
  private readonly actions = inject(SwarmActionRunner);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly drafts = inject(ComposeDraftHandoffService);

  readonly swarm = input.required<SwarmDetail>();
  readonly adminMode = input(false);
  readonly editable = input(true);
  readonly changed = output<void>();

  readonly t = {
    title: $localize`:@@featureContainerSwarm-tabStacks:Stacks`,
    add: $localize`:@@featureContainerSwarm-addStack:Add stack`,
    edit: $localize`:@@featureContainerSwarm-editStack:Edit stack`,
    view: $localize`:@@featureContainerSwarm-viewStack:Show files`,
    back: $localize`:@@featureContainerSwarm-backToStacks:Back`,
    limits: $localize`:@@featureContainerManager-limitsTitle:Resource limits`,
    redeploy: $localize`:@@featureContainerSwarm-redeployStack:Redeploy`,
    redeployed: $localize`:@@featureContainerSwarm-stackRedeployed:The stack is being deployed again.`,
    remove: $localize`:@@featureContainerSwarm-removeStack:Remove stack`,
    empty: $localize`:@@featureContainerSwarm-noStacks:No stacks yet.`,
    name: $localize`:@@featureContainerSwarm-stackName:Stack name`,
    nameHint: $localize`:@@featureContainerSwarm-stackNameHint:Lower-case letters, digits, - and _.`,
    saved: $localize`:@@featureContainerSwarm-stackSaved:The stack was saved and is being deployed.`,
    prepared: $localize`:@@featureContainerSwarm-stackPrepared:The stack was saved. It is deployed once the swarm runs.`,
    volumes: $localize`:@@featureContainerSwarm-volumesInfo:A service with local data stays on one server and waits while that server is down.`,
    cancel: $localize`:@@featureContainerManager-cancel:Cancel`,
    save: $localize`:@@featureContainerManager-saveDeploy:Save and deploy`,
    savePrepared: $localize`:@@featureContainerManager-save:Save`,
  };

  /** Open editor; `stack` null: a new one. */
  readonly editor = signal<{ stack: SwarmStack | null; loading: boolean } | null>(null);
  readonly editorError = signal<string | null>(null);
  readonly hints = signal<string[]>([]);
  /** Where the services with local data are pinned, and why. */
  readonly pins = signal<string[]>([]);
  /** Volumes that need the customer before the stack is saved. */
  readonly openVolumes = signal<SwarmStackVolume[]>([]);
  readonly volumesOpen = signal(false);
  readonly yaml = signal('');
  readonly env = signal('');
  readonly envRevealed = signal(true);
  readonly name = signal('');
  readonly saving = signal(false);
  readonly busy = this.actions.busy;
  readonly limitsOpen = signal(false);
  readonly limitsTarget = signal<ContainerLimitsTarget | null>(null);
  readonly removeOpen = signal(false);
  private readonly removeTarget = signal<SwarmStack | null>(null);

  readonly planned = computed(() => this.swarm().state === 'planned');
  readonly saveable = computed(
    () =>
      !this.saving() &&
      !this.editor()?.stack?.owner &&
      !!this.yaml().trim() &&
      (!!this.editor()?.stack || /^[a-z0-9][a-z0-9_-]{0,62}$/.test(this.name().trim())),
  );
  readonly networkText = computed(() => {
    const network = this.swarm().sharedNetwork;

    return $localize`:@@featureContainerSwarm-sharedNetwork:Stacks reach each other over the network ${network}:network:; add it to the compose file as an external network.`;
  });
  readonly removeText = computed(() => {
    const name = this.removeTarget()?.name ?? '';

    return $localize`:@@featureContainerSwarm-removeStackText:The services and networks of ${name}:stack: are removed from all servers. Volumes stay on the servers.`;
  });

  readonly columns: FpcTableColumn<SwarmStack>[] = [
    {
      id: 'state',
      label: $localize`:@@featureContainerSwarm-colState:State`,
      type: 'state',
      state: stackState,
    },
    { id: 'name', label: $localize`:@@featureContainerSwarm-name:Name`, value: ({ name }) => name, required: true },
    {
      id: 'lastDeployedAt',
      label: $localize`:@@featureContainerSwarm-colDeployed:Last deployed`,
      value: ({ lastDeployedAt }) => lastDeployedAt ?? '',
    },
    {
      id: 'error',
      label: $localize`:@@featureContainerSwarm-colError:Error`,
      value: (stack) => stack.error ?? stoppedServicesText(stack),
    },
  ];
  readonly ownedText = ownedText;
  readonly rowMenu = (stack: SwarmStack): FpcMenuItem[] =>
    this.editable() && stack.state !== 'removing'
      ? stack.owner
        ? [{ id: 'edit', label: this.t.view, icon: 'eye' }]
        : [
            { id: 'edit', label: this.t.edit, icon: 'pencil' },
            { id: 'limits', label: this.t.limits, icon: 'speedometer2' },
            { id: 'redeploy', label: this.t.redeploy, icon: 'arrow-repeat', disabled: this.planned() },
            { id: 'remove', label: this.t.remove, icon: 'trash', danger: true, dividerBefore: true },
          ]
      : [];

  ngOnInit(): void {
    const draft = this.drafts.takeStack(this.swarm().id);

    if (!draft) return;

    // Handed over by another add-on (customized application of the store).
    this.open(null, draft.composeYaml, draft.env);
    this.name.set(draft.name);
    this.envRevealed.set(false);
    this.hints.set(draft.notes ?? []);
  }

  onRowAction(stack: SwarmStack, action: string): void {
    switch (action) {
      case 'edit':
        this.edit(stack);
        break;
      case 'limits':
        this.limitsTarget.set({ kind: 'stack', swarmId: this.swarm().id, stackId: stack.id, name: stack.name });
        this.limitsOpen.set(true);
        break;
      case 'redeploy':
        this.actions.run(this.service.redeployStack(this.swarm().id, stack.id, this.adminMode()), {
          success: this.t.redeployed,
          done: () => this.changed.emit(),
        });
        break;
      case 'remove':
        this.removeTarget.set(stack);
        this.removeOpen.set(true);
        break;
    }
  }

  add(): void {
    this.open(null, NEW_STACK_TEMPLATE, '');
  }

  edit(stack: SwarmStack): void {
    if (!this.editable() || stack.state === 'removing') return;

    this.open(stack, '', '');
    this.editor.set({ stack, loading: true });
    this.service
      .getStack(this.swarm().id, stack.id, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          // Another stack was opened (or the editor closed) meanwhile.
          if (this.editor()?.stack?.id !== stack.id) return;

          this.yaml.set(detail.composeYaml);
          this.env.set(detail.env);
          this.hints.set(detail.hints.map(hintText));
          this.pins.set(detail.volumes.map(volumePinText));
          this.editor.set({ stack, loading: false });
        },
        error: (error: unknown) => {
          this.close();
          this.notify.error(containersErrorMessage(error));
        },
      });
  }

  close(): void {
    this.editor.set(null);
    this.yaml.set('');
    this.env.set('');
    this.hints.set([]);
    this.pins.set([]);
    this.volumesOpen.set(false);
  }

  /** Looks at the local data first: new volumes get a server, and open questions are asked before anything is saved. */
  save(): void {
    const editor = this.editor();

    if (!editor || !this.saveable()) return;

    const input = { name: editor.stack?.name ?? this.name().trim(), composeYaml: this.yaml(), env: this.env() };

    this.saving.set(true);
    this.editorError.set(null);
    this.service
      .previewStack(this.swarm().id, input, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ volumes }) => {
          this.saving.set(false);

          if (openStackVolumes(volumes).length === 0) {
            this.store([]);

            return;
          }

          this.openVolumes.set(volumes);
          this.volumesOpen.set(true);
        },
        error: (error: unknown) => this.failed(error),
      });
  }

  store(volumes: SwarmStackVolumeChoice[]): void {
    const editor = this.editor();

    if (!editor || this.saving()) return;

    const input = { composeYaml: this.yaml(), env: this.env(), ...(volumes.length > 0 ? { volumes } : {}) };
    const swarmId = this.swarm().id;

    this.saving.set(true);
    this.editorError.set(null);
    (editor.stack
      ? this.service.updateStack(swarmId, editor.stack.id, input, this.adminMode())
      : this.service.createStack(swarmId, { ...input, name: this.name().trim() }, this.adminMode())
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail: SwarmStackDetail) => {
          this.saving.set(false);
          this.close();
          // Still true after saving: what swarms handle differently stays visible above the list.
          this.hints.set(detail.hints.map(hintText));
          this.notify.success(this.planned() ? this.t.prepared : this.t.saved);
          this.changed.emit();
        },
        error: (error: unknown) => this.failed(error),
      });
  }

  confirmRemove(): void {
    const stack = this.removeTarget();

    if (!stack) return;

    this.actions.run(this.service.removeStack(this.swarm().id, stack.id, this.adminMode()), {
      done: () => this.changed.emit(),
    });
  }

  private failed(error: unknown): void {
    this.saving.set(false);
    this.editorError.set(containersErrorMessage(error));
  }

  private open(stack: SwarmStack | null, yaml: string, env: string): void {
    this.name.set('');
    this.yaml.set(yaml);
    this.env.set(env);
    this.envRevealed.set(stack === null);
    this.hints.set([]);
    this.pins.set([]);
    this.editorError.set(null);
    this.editor.set({ stack, loading: false });
  }
}
