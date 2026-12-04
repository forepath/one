import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  ElementRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminVehiclesService,
  type VehicleAttachment,
  type VehicleAttachmentOwner,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcModalComponent,
} from '@forepath/shared/frontend/ui-components';
import { firstValueFrom } from 'rxjs';

import { formatBillingDateTime } from '../billing-format';
import { DB_DL_DELETE, DB_DL_DOWNLOAD, DB_DL_PREVIEW } from '../shared/data-list';
import { billingDownloadErrorMessage } from '../shared/download-error';

import { emptyVehicleResource, formatFileSize, saveVehicleBlob } from './vehicles-ui';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

/** Blob → `data:` URL (the console CSP allows `data:` images, not `blob:`). */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Photos and documents of a vehicle, accident, fuel receipt or workshop report: list with upload (optional caption),
 * preview of photos (direct preview route), download (through the spooler) and delete.
 */
@Component({
  selector: 'framework-vehicle-attachments',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="d-flex flex-column gap-3" data-testid="vehicle-attachments">
      @if (!readOnly()) {
        <div class="d-flex flex-wrap gap-2 align-items-start">
          <input
            #fileInput
            type="file"
            class="form-control form-control-sm flex-grow-1 vehicle-attachments__file"
            [accept]="accept"
            [disabled]="busy()"
            (change)="onFileSelected($event)"
            [attr.aria-label]="fileLabel"
            data-testid="vehicle-attachment-file"
          />
          <fpc-form-control
            class="flex-grow-1 vehicle-attachments__caption"
            size="sm"
            [controlId]="'vehicleAttachmentCaption-' + ownerId()"
            [name]="'vehicleAttachmentCaption-' + ownerId()"
            [placeholder]="captionLabel"
            [ariaLabel]="captionLabel"
            [maxLength]="255"
            [disabled]="busy()"
            [(ngModel)]="caption"
          />
          <fpc-button
            variant="secondary"
            size="sm"
            [disabled]="!file() || busy()"
            [loading]="uploading()"
            (clicked)="upload()"
            data-testid="vehicle-attachment-upload"
          >
            <i class="bi bi-upload me-1" aria-hidden="true"></i>{{ uploadLabel }}
          </fpc-button>
        </div>
      }
      @if (error(); as message) {
        <fpc-alert variant="danger" [message]="message" dismissible (closed)="error.set(null)" />
      }
      @if (attachments().loading && list().length === 0) {
        <fpc-empty-state size="sm" loading />
      } @else if (list().length === 0) {
        <p class="text-body-secondary small mb-0" data-testid="vehicle-attachments-empty">{{ emptyLabel }}</p>
      } @else {
        <ul class="list-group list-group-flush small">
          @for (item of list(); track item.id) {
            <li class="list-group-item d-flex align-items-center gap-2 px-0" data-testid="vehicle-attachment">
              <i
                class="bi fs-5 text-body-secondary"
                [class.bi-file-earmark-image]="item.isImage"
                [class.bi-file-earmark-pdf]="!item.isImage"
                aria-hidden="true"
              ></i>
              <span class="flex-grow-1 min-w-0">
                <span class="d-block text-truncate">{{ item.caption || item.fileName }}</span>
                <span class="d-block text-body-secondary text-truncate"
                  >{{ item.fileName }} ({{ size(item.byteSize) }}), {{ date(item.createdAt) }}</span
                >
              </span>
              @if (item.isImage && item.contentType !== 'image/heic' && item.contentType !== 'image/heif') {
                <button
                  type="button"
                  class="btn btn-sm btn-link p-0"
                  [disabled]="loadingId() === item.id"
                  [title]="previewLabel"
                  [attr.aria-label]="previewLabel"
                  (click)="preview(item)"
                >
                  <i class="bi bi-eye" aria-hidden="true"></i>
                </button>
              }
              <button
                type="button"
                class="btn btn-sm btn-link p-0"
                [disabled]="loadingId() === item.id"
                [title]="downloadLabel"
                [attr.aria-label]="downloadLabel"
                (click)="download(item)"
              >
                <i class="bi bi-download" aria-hidden="true"></i>
              </button>
              @if (!readOnly()) {
                <button
                  type="button"
                  class="btn btn-sm btn-link p-0 text-danger"
                  [title]="deleteLabel"
                  [attr.aria-label]="deleteLabel"
                  (click)="askDelete(item)"
                >
                  <i class="bi bi-trash" aria-hidden="true"></i>
                </button>
              }
            </li>
          }
        </ul>
      }
    </div>

    <fpc-modal [(open)]="previewOpen" [title]="previewTitle()" size="lg">
      @if (previewUrl(); as url) {
        <img [src]="url" class="img-fluid d-block mx-auto" [alt]="previewTitle()" />
      } @else {
        <fpc-empty-state size="sm" loading />
      }
    </fpc-modal>

    <fpc-confirm-dialog
      [(open)]="confirmDeleteOpen"
      i18n-title="@@featureVehiclesFiles-deleteTitle"
      title="Delete file?"
      [message]="mutationError() ?? deleteTarget()?.fileName ?? null"
      [confirmLabel]="deleteLabel"
      danger
      [busy]="mutating()"
      (confirmed)="runDelete()"
    />
  `,
  styles: [
    `
      .vehicle-attachments__file {
        min-width: 12rem;
        max-width: 22rem;
      }

      .vehicle-attachments__caption {
        min-width: 10rem;
        max-width: 18rem;
      }
    `,
  ],
})
export class VehicleAttachmentsComponent {
  readonly ownerType = input.required<VehicleAttachmentOwner>();
  readonly ownerId = input.required<string>();
  readonly readOnly = input(false);

  private readonly facade = inject(VehiclesFacade);
  private readonly service = inject(AdminVehiclesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly accept = ACCEPT;
  readonly fileLabel = $localize`:@@featureVehiclesFiles-file:Photo or PDF`;
  readonly captionLabel = $localize`:@@featureVehiclesFiles-caption:Caption (optional)`;
  readonly uploadLabel = $localize`:@@featureVehiclesFiles-upload:Upload`;
  readonly emptyLabel = $localize`:@@featureVehiclesFiles-empty:No photos or documents yet.`;
  readonly previewLabel = DB_DL_PREVIEW;
  readonly downloadLabel = DB_DL_DOWNLOAD;
  readonly deleteLabel = DB_DL_DELETE;

  readonly attachments = toSignal(this.facade.attachments$, {
    initialValue: emptyVehicleResource<VehicleAttachment[]>(),
  });
  /** Files of this owner only (the resource is shared by every file list of the fleet pages). */
  readonly list = computed(() =>
    (this.attachments().data ?? []).filter((a) => a.ownerId === this.ownerId() && a.ownerType === this.ownerType()),
  );
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly mutationKind = toSignal(this.facade.mutationKind$, { initialValue: null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  readonly file = signal<File | null>(null);
  caption = '';
  readonly uploading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly loadingId = signal<string | null>(null);
  readonly previewOpen = signal(false);
  readonly previewTitle = signal('');
  readonly previewUrl = signal<string | null>(null);
  readonly confirmDeleteOpen = signal(false);
  readonly deleteTarget = signal<VehicleAttachment | null>(null);
  private readonly previews = new Map<string, string>();

  constructor() {
    effect(() => {
      const ownerType = this.ownerType();
      const ownerId = this.ownerId();

      if (ownerId) untracked(() => this.facade.load({ key: 'attachments', ownerType, ownerId }));
    });

    effect(() => {
      const last = this.lastMutation();

      if (!last) return;

      untracked(() => {
        if (last.kind === 'uploadAttachment' && this.uploading()) {
          this.uploading.set(false);
          this.busy.set(false);
          this.file.set(null);
          this.caption = '';

          const input = this.fileInput()?.nativeElement;

          if (input) input.value = '';
        } else if (last.kind === 'deleteAttachment') {
          this.confirmDeleteOpen.set(false);
          this.deleteTarget.set(null);
        }
      });
    });

    effect(() => {
      const error = this.mutationError();
      const kind = this.mutationKind();

      if (error && kind === 'uploadAttachment') {
        untracked(() => {
          if (this.uploading()) {
            this.error.set(error);
            this.uploading.set(false);
            this.busy.set(false);
          }
        });
      }
    });
  }

  size(bytes: number): string {
    return formatFileSize(bytes);
  }

  date(value: string): string {
    return formatBillingDateTime(value);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;

    this.file.set(input.files?.[0] ?? null);
  }

  upload(): void {
    const file = this.file();

    if (!file || this.busy()) return;

    this.error.set(null);
    this.uploading.set(true);
    this.busy.set(true);
    this.facade.clearMutation();
    this.facade.mutate({
      kind: 'uploadAttachment',
      ownerType: this.ownerType(),
      ownerId: this.ownerId(),
      file,
      caption: this.caption.trim() || null,
    });
  }

  async preview(item: VehicleAttachment): Promise<void> {
    this.previewTitle.set(item.caption || item.fileName);
    this.previewUrl.set(this.previews.get(item.id) ?? null);
    this.previewOpen.set(true);

    if (this.previews.has(item.id)) return;

    const url = await this.fetch(item, async (blob) => blobToDataUrl(blob), true);

    if (url) {
      this.previews.set(item.id, url);
      this.previewUrl.set(url);
    } else {
      this.previewOpen.set(false);
    }
  }

  async download(item: VehicleAttachment): Promise<void> {
    await this.fetch(item, async (blob) => saveVehicleBlob(blob, item.fileName));
  }

  askDelete(item: VehicleAttachment): void {
    this.facade.clearMutation();
    this.deleteTarget.set(item);
    this.confirmDeleteOpen.set(true);
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (target) {
      this.previews.delete(target.id);
      this.facade.mutate({ kind: 'deleteAttachment', id: target.id });
    }
  }

  /** Spools the file and hands its content to `use` (errors show above the list). */
  private async fetch<T>(item: VehicleAttachment, use: (blob: Blob) => Promise<T>, preview = false): Promise<T | null> {
    this.error.set(null);
    this.loadingId.set(item.id);

    try {
      const viewTenantId = await firstValueFrom(this.facade.viewTenantId$.pipe(takeUntilDestroyed(this.destroyRef)));
      // Previews are shown in the console (direct route); downloads go through the spooler.
      const blob = await firstValueFrom(
        preview
          ? this.service.previewAttachment(item.id, viewTenantId ?? undefined)
          : this.service.downloadAttachment(item.id, viewTenantId ?? undefined),
      );

      return await use(blob);
    } catch (error) {
      this.error.set(billingDownloadErrorMessage(error));

      return null;
    } finally {
      this.loadingId.set(null);
    }
  }
}
