import { inject, Injectable } from '@angular/core';
import type {
  ComposeDraft,
  ContainerManagerConsole,
  StackDraft,
  SwarmServerName,
} from '@decabill/container-manager-api';
import { firstValueFrom } from 'rxjs';

import { knownContainersError, serverName } from '../labels/container-swarms.labels';
import { ContainerDraftsFacade } from '../state/container-drafts/container-drafts.facade';

import { ContainerSwarmsService } from './container-swarms.service';

/** What other add-ons use of this one. */
@Injectable()
export class ContainerManagerConsoleService implements ContainerManagerConsole {
  private readonly drafts = inject(ContainerDraftsFacade);
  private readonly swarms = inject(ContainerSwarmsService);

  offerProject(draft: ComposeDraft): void {
    this.drafts.offerProject(draft);
  }

  offerStack(draft: StackDraft): void {
    this.drafts.offerStack(draft);
  }

  async listServerNames(swarmId: string, asAdmin: boolean): Promise<SwarmServerName[]> {
    const { nodes } = await firstValueFrom(this.swarms.get(swarmId, asAdmin));

    return nodes.map((node) => ({ itemId: node.itemId, name: serverName(node) }));
  }

  describeError(error: unknown): string | null {
    return knownContainersError(error) ?? null;
  }
}
