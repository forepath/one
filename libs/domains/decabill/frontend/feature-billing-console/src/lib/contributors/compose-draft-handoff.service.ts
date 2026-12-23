import { Injectable } from '@angular/core';

/**
 * Prefill of the Container Manager's "new compose project" editor, handed over by another contributor (the
 * Application Store's advanced mode). Kept in memory only (never in URLs or storage: the `.env` holds secrets) and
 * taken once by the Container Manager tab of the same service.
 */
export interface ComposeDraft {
  subscriptionId: string;
  itemId: string;
  name: string;
  composeYaml: string;
  env: string;
  /** Template the draft was rendered from (`application-store:<app>@<version>`). */
  origin?: string;
  /** Notes shown above the editor (e.g. DNS records to add by hand). */
  notes?: string[];
}

@Injectable({ providedIn: 'root' })
export class ComposeDraftHandoffService {
  private draft: (ComposeDraft & { expiresAt: number }) | null = null;

  /** Stores a draft for the Container Manager tab of the service (valid for a few minutes). */
  offer(draft: ComposeDraft): void {
    this.draft = { ...draft, expiresAt: Date.now() + 5 * 60_000 };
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
}
