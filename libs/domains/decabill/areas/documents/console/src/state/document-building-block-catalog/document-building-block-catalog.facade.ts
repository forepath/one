import { Injectable, inject, signal } from '@angular/core';
import { type DocumentBuildingBlockListItem, type DocumentBuildingBlockResponse } from '@decabill/documents-api';

import { AdminDocumentBuildingBlocksService } from '../../services/admin-document-building-blocks.service';

/** Building blocks the editor offers (published, not archived) and their details (role placeholders), cached. */
@Injectable()
export class DocumentBuildingBlockCatalogFacade {
  private readonly service = inject(AdminDocumentBuildingBlocksService);
  private readonly pending = new Set<string>();
  private listRequested = false;

  readonly published = signal<DocumentBuildingBlockListItem[]>([]);
  readonly loading = signal(false);
  readonly details = signal<Record<string, DocumentBuildingBlockResponse>>({});

  /** Loads the published blocks once (up to 200). */
  loadPublished(): void {
    if (this.listRequested) return;

    this.listRequested = true;
    this.loading.set(true);
    this.service.list({ limit: 200, offset: 0 }).subscribe({
      next: (page) => {
        this.published.set(page.items.filter((block) => block.currentVersion > 0 && !block.archivedAt));
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.listRequested = false;
      },
    });
  }

  /** Loads a block's details once (published content: titles, markdown, role placeholders). */
  ensureDetail(id: string): void {
    if (!id || this.details()[id] || this.pending.has(id)) return;

    this.pending.add(id);
    this.service.get(id).subscribe({
      next: (block) => {
        this.pending.delete(id);
        this.details.update((details) => ({ ...details, [id]: block }));
      },
      error: () => this.pending.delete(id),
    });
  }
}
