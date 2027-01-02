import { inject, Injectable, signal } from '@angular/core';

import { containerActionQuestion, removeQuestion } from '../../labels/container-confirmations.labels';
import { lockedTitle } from '../../labels/container-resources.labels';
import { ContainerManagerFacade } from '../../state/container-manager/container-manager.facade';
import type { ContainerLimitsTarget } from '../../types/container-limits.types';
import type { ContainerConfirmation } from '../../types/container-manager-tab.types';
import type {
  ContainerManagerComposeDeployOptions,
  ContainerManagerComposeProject,
  ContainerManagerContainer,
  ContainerManagerContainerAction,
  ContainerManagerRemovableType,
} from '../../types/container-manager.types';
import { isComposeEditable } from '../../utils/container-resources.utils';

import { ContainerManagerTabStore } from './container-manager-tab.store';

/** What can be done with a resource, and the dialogs that ask about it first. */
@Injectable()
export class ContainerActionsStore {
  private readonly facade = inject(ContainerManagerFacade);
  private readonly tab = inject(ContainerManagerTabStore);

  private readonly question = signal<ContainerConfirmation | null>(null);
  private readonly target = signal<ContainerManagerComposeProject | null>(null);
  private readonly limits = signal<ContainerLimitsTarget | null>(null);

  readonly confirmation = this.question.asReadonly();
  readonly confirmOpen = signal(false);
  /** Project that the dialogs for deploying again and removing are about. */
  readonly project = this.target.asReadonly();
  readonly redeployOpen = signal(false);
  readonly removeComposeOpen = signal(false);
  readonly limitsTarget = this.limits.asReadonly();
  readonly limitsOpen = signal(false);

  /** A start runs at once. Stopping and restarting ask first, because they interrupt the service. */
  runContainerAction({ id, name }: ContainerManagerContainer, action: ContainerManagerContainerAction): void {
    if (action === 'start') this.facade.runContainerAction(id, action);
    else this.ask({ ...containerActionQuestion(action, name), run: () => this.facade.runContainerAction(id, action) });
  }

  remove(type: ContainerManagerRemovableType, id: string, name: string): void {
    this.ask({ ...removeQuestion(type, name), run: () => this.facade.removeResource(type, id) });
  }

  confirm(): void {
    this.confirmation()?.run();
    this.confirmOpen.set(false);
    this.question.set(null);
  }

  cancel(): void {
    this.question.set(null);
  }

  askRedeploy(project: ContainerManagerComposeProject): void {
    this.target.set(project);
    this.redeployOpen.set(true);
  }

  redeploy(options: ContainerManagerComposeDeployOptions): void {
    const project = this.project();

    if (project) this.facade.redeployCompose(project.name, options);

    this.redeployOpen.set(false);
  }

  askRemoveCompose(project: ContainerManagerComposeProject): void {
    this.target.set(project);
    this.removeComposeOpen.set(true);
  }

  removeCompose(withVolumes: boolean): void {
    const project = this.project();

    if (project) this.facade.removeCompose(project.name, withVolumes);

    this.removeComposeOpen.set(false);
  }

  openLimits(target: ContainerLimitsTarget | null): void {
    if (!target) return;

    this.limits.set(target);
    this.limitsOpen.set(true);
  }

  /** Containers of a compose project get their limits from its file. `null`: they cannot be changed here. */
  containerLimits(container: ContainerManagerContainer): ContainerLimitsTarget | null {
    const service = this.tab.service();

    if (!service || lockedTitle(container)) return null;

    if (!container.composeProject) {
      return { kind: 'container', subscriptionId: service.subscriptionId, itemId: service.itemId, container };
    }

    const project = this.tab.resources()?.composeProjects.find(({ name }) => name === container.composeProject);

    return project ? this.composeLimits(project) : null;
  }

  composeLimits(project: ContainerManagerComposeProject): ContainerLimitsTarget | null {
    const service = this.tab.service();

    return !service || project.owner || !isComposeEditable(project)
      ? null
      : { kind: 'compose', subscriptionId: service.subscriptionId, itemId: service.itemId, name: project.name };
  }

  private ask(confirmation: ContainerConfirmation): void {
    this.question.set(confirmation);
    this.confirmOpen.set(true);
  }
}
