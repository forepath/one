import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import type { Subscription } from 'rxjs';

import { resourceRows } from '../../labels/container-resource-rows.labels';
import { ContainerManagerFacade } from '../../state/container-manager/container-manager.facade';
import { SwarmsFacade } from '../../state/swarms/swarms.facade';
import type { ContainerServiceRef } from '../../types/container-manager-tab.types';
import type { ContainerManagerResourceRef, ContainerManagerResourceType } from '../../types/container-manager.types';
import type { ServiceSwarm } from '../../types/container-swarms.types';
import { pickRows } from '../../utils/container-resources.utils';

/** What is on the server, and what of it is open. Shared by the list and the details of the tab. */
@Injectable()
export class ContainerManagerTabStore {
  private readonly facade = inject(ContainerManagerFacade);
  private readonly swarms = inject(SwarmsFacade);
  private readonly destroyRef = inject(DestroyRef);

  private readonly ref = signal<ContainerServiceRef | null>(null);
  private readonly swarmOverview = signal<ServiceSwarm | null>(null);
  private readonly isSwarmOpen = signal(false);
  private swarmRequest?: Subscription;

  readonly service = this.ref.asReadonly();
  readonly resources = toSignal(this.facade.resources$, { initialValue: null });
  readonly selected = toSignal(this.facade.selected$, { initialValue: null });
  readonly pendingAction = toSignal(this.facade.pendingAction$, { initialValue: null });
  readonly composeEditor = toSignal(this.facade.composeEditor$, { initialValue: null });
  readonly rows = computed(() => {
    const resources = this.resources();

    return resources ? resourceRows(resources) : null;
  });
  /** `null` until the first answer. */
  readonly serviceSwarm = this.swarmOverview.asReadonly();
  readonly swarmOpen = this.isSwarmOpen.asReadonly();
  /** The list on small screens. */
  readonly sidebarOpen = signal(false);

  readonly compose = computed(() => this.resources()?.composeProjects.find(({ name }) => this.isOpen('compose', name)));
  readonly container = computed(() => this.resources()?.containers.find(({ id }) => this.isOpen('container', id)));
  readonly image = computed(() => this.resources()?.images.find(({ id }) => this.isOpen('image', id)));
  readonly volume = computed(() => this.resources()?.volumes.find(({ name }) => this.isOpen('volume', name)));
  readonly network = computed(() => this.resources()?.networks.find(({ id }) => this.isOpen('network', id)));
  /** The details only take space while something is open. */
  readonly detailsOpen = computed(
    () =>
      this.composeEditor() !== null ||
      (this.swarmOpen() && this.serviceSwarm() !== null) ||
      !!(this.compose() ?? this.container() ?? this.image() ?? this.volume() ?? this.network()),
  );

  enter(service: ContainerServiceRef): void {
    this.ref.set(service);
    this.facade.enter(service.subscriptionId, service.itemId, service.adminMode);
    this.isSwarmOpen.set(false);
    this.swarmOverview.set(null);
    this.loadSwarm();
  }

  open(ref: ContainerManagerResourceRef): void {
    this.isSwarmOpen.set(false);
    this.facade.select(ref);
    this.sidebarOpen.set(false);
  }

  openSwarm(): void {
    this.facade.closeComposeEditor();
    this.facade.select(null);
    this.isSwarmOpen.set(true);
    this.sidebarOpen.set(false);
  }

  openComposeEditor(name: string | null): void {
    if (name === null) {
      this.isSwarmOpen.set(false);
      this.sidebarOpen.set(false);
    }

    this.facade.openComposeEditor(name);
  }

  refresh(): void {
    this.facade.reload();
    this.loadSwarm();
  }

  /** Without an answer the swarm stays as it is: the containers do not depend on it. */
  loadSwarm(): void {
    const service = this.ref();

    if (!service) return;

    this.swarmRequest?.unsubscribe();
    this.swarmRequest = this.swarms
      .ofService(service.subscriptionId, service.itemId, service.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (overview) => this.swarmOverview.set(overview), error: () => undefined });
  }

  isOpen(type: ContainerManagerResourceType, id: string): boolean {
    const selected = this.selected();

    return selected?.type === type && selected.id === id;
  }

  isPending(type: ContainerManagerResourceType, id: string): boolean {
    return this.pendingAction() === `${type}:${id}`;
  }

  rowsOf(type: ContainerManagerResourceType, ids: readonly string[]): ReturnType<typeof pickRows> {
    return pickRows(this.rows(), type, ids);
  }
}
