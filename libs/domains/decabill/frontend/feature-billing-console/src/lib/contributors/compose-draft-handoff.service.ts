import { Injectable } from '@angular/core';

/**
 * Prefill of the Container Manager's "new compose project" editor, handed over by another contributor (the
 * Application Store's advanced mode). Kept in memory only (never in URLs or storage: the `.env` holds secrets) and
 * taken once by the Container Manager tab of the same service, or by the stacks of the same swarm.
 */
export interface ComposeDraftFiles {
  name: string;
  composeYaml: string;
  env: string;
  /** Template the draft was rendered from (`application-store:<app>@<version>`). */
  origin?: string;
  /** Notes shown above the editor (e.g. DNS records to add by hand). */
  notes?: string[];
}

export interface ComposeDraft extends ComposeDraftFiles {
  subscriptionId: string;
  itemId: string;
}

export interface StackDraft extends ComposeDraftFiles {
  swarmId: string;
}

const VALID_MS = 5 * 60_000;

@Injectable({ providedIn: 'root' })
export class ComposeDraftHandoffService {
  private draft: (ComposeDraft & { expiresAt: number }) | null = null;
  private stackDraft: (StackDraft & { expiresAt: number }) | null = null;

  /** Stores a draft for the Container Manager tab of the service (valid for a few minutes). */
  offer(draft: ComposeDraft): void {
    this.draft = { ...draft, expiresAt: Date.now() + VALID_MS };
  }

  /** Takes the draft of the service (once). */
  take(subscriptionId: string, itemId: string): ComposeDraft | null {
    const draft = this.draft;

    if (!draft || draft.subscriptionId !== subscriptionId || draft.itemId !== itemId || draft.expiresAt < Date.now()) {
      return null;
    }

    this.draft = null;

    return draft;
  }

  /** Stores a draft for the stack editor of a swarm (valid for a few minutes). */
  offerStack(draft: StackDraft): void {
    this.stackDraft = { ...draft, expiresAt: Date.now() + VALID_MS };
  }

  /** Takes the draft of the swarm (once). */
  takeStack(swarmId: string): StackDraft | null {
    const draft = this.stackDraft;

    if (!draft || draft.swarmId !== swarmId || draft.expiresAt < Date.now()) return null;

    this.stackDraft = null;

    return draft;
  }
}
