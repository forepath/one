import { Injectable } from '@angular/core';
import type { ComposeDraft, StackDraft } from '@decabill/container-manager-api';

import { DRAFT_VALID_MS } from '../../constants/container-manager.constants';

/**
 * Files for the editor of a new project or stack, handed over by another add-on. They stay in memory, never in
 * addresses or the storage of the browser, because the `.env` holds secrets. Each draft is taken once.
 */
@Injectable()
export class ContainerDraftsFacade {
  private project: (ComposeDraft & { expiresAt: number }) | null = null;
  private stack: (StackDraft & { expiresAt: number }) | null = null;

  offerProject(draft: ComposeDraft): void {
    this.project = { ...draft, expiresAt: Date.now() + DRAFT_VALID_MS };
  }

  takeProject(subscriptionId: string, itemId: string): ComposeDraft | null {
    const draft = this.project;

    if (!draft || draft.subscriptionId !== subscriptionId || draft.itemId !== itemId || draft.expiresAt < Date.now()) {
      return null;
    }

    this.project = null;

    return draft;
  }

  offerStack(draft: StackDraft): void {
    this.stack = { ...draft, expiresAt: Date.now() + DRAFT_VALID_MS };
  }

  takeStack(swarmId: string): StackDraft | null {
    const draft = this.stack;

    if (!draft || draft.swarmId !== swarmId || draft.expiresAt < Date.now()) return null;

    this.stack = null;

    return draft;
  }
}
