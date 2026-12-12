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

import { formatBillingDateTime } from '../../billing-format';
import { DB_DL_DELETE, DB_DL_DOWNLOAD, DB_DL_PREVIEW } from '../../shared/data-list';
import { billingDownloadErrorMessage } from '../../shared/download-error';
import { emptyVehicleResource, formatFileSize, saveVehicleBlob } from '../vehicles-ui';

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
  templateUrl: './vehicle-attachments.component.html',
  styleUrl: './vehicle-attachments.component.scss',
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
