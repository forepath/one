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
  type WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminVehiclesService,
  type VehicleAttachment,
  type VehicleAttachmentOwner,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_DELETE, DB_DL_DOWNLOAD, DB_DL_PREVIEW } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcListEditorComponent,
  FpcListEditorItemActionsDirective,
  FpcListEditorItemDirective,
  FpcModalComponent,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import {
  type ModalSwapState,
  restoreUnderlyingModal,
  swapToOverlayModal,
} from '@forepath/shared/frontend/util-modal-flow';
import { firstValueFrom } from 'rxjs';

import { billingDownloadErrorMessage } from '../../shared/download-error';
import { emptyVehicleResource, formatFileSize, vehicleMutationSuccessMessage } from '../vehicles-ui';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

/** One row of the list: a saved file, or the picked file waiting for its caption and upload (draft). */
export type VehicleAttachmentRow =
  | { item: VehicleAttachment; draft?: undefined }
  | { item?: undefined; draft: { name: string } };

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
 * Photos and documents of a vehicle, accident, fuel receipt or workshop report: a rows list box whose header "+" picks a
 * file into a draft row (optional caption, upload / discard), preview of photos (direct preview route), download
 * (through the spooler) and delete.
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
    FpcListEditorComponent,
    FpcListEditorItemActionsDirective,
    FpcListEditorItemDirective,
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
  /** Header of the list box (the section title, e.g. "Receipts"). */
  readonly label = input<string | null>(null);
  /**
   * The open state of the modal this list sits in (a fuel, maintenance or accident form), if any: the preview and the
   * delete confirmation then swap with that modal instead of stacking on top of it.
   */
  readonly hostModalOpen = input<WritableSignal<boolean> | null>(null);
  /** The host's swap state, so it can tell a return from an overlay (`restoring`) from a fresh open. */
  readonly hostSwap = input<ModalSwapState | null>(null);

  private readonly facade = inject(VehiclesFacade);
  private readonly notify = inject(NotifyService);
  private readonly service = inject(AdminVehiclesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly accept = ACCEPT;
  readonly fileLabel = $localize`:@@featureVehiclesFiles-file:Photo or PDF`;
  readonly captionLabel = $localize`:@@featureVehiclesFiles-caption:Caption (optional)`;
  readonly uploadLabel = $localize`:@@featureVehiclesFiles-upload:Upload`;
  readonly addFileLabel = $localize`:@@featureVehiclesFiles-add:Add file`;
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
  /** The picked file, shown as a draft row until it is uploaded or discarded. */
  readonly draft = computed(() => {
    const file = this.file();

    return file ? { name: file.name } : null;
  });
  /** Saved files first, the draft (if any) last: where the header "+" adds it. */
  readonly rows = computed<VehicleAttachmentRow[]>(() => {
    const draft = this.draft();
    const saved: VehicleAttachmentRow[] = this.list().map((item) => ({ item }));

    return draft ? [...saved, { draft }] : saved;
  });
  readonly rowLabel = (row: VehicleAttachmentRow): string =>
    row.draft ? row.draft.name : row.item.caption || row.item.fileName;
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
  private readonly ownSwap: ModalSwapState = { suspended: false };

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
          this.notify.success(vehicleMutationSuccessMessage(last.kind));
          this.uploading.set(false);
          this.busy.set(false);
          this.discardDraft();
        } else if (last.kind === 'deleteAttachment' && this.confirmDeleteOpen()) {
          this.notify.success(vehicleMutationSuccessMessage(last.kind));
          this.confirmDeleteOpen.set(false);
          this.deleteTarget.set(null);
          this.restoreHost();
        }
      });
    });

    effect(() => {
      const error = this.mutationError();
      const kind = this.mutationKind();

      if (error && kind === 'uploadAttachment') {
        untracked(() => {
          if (this.uploading()) {
            this.showError(error);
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

  /** Header "+": choose the file; it then waits in a draft row for its caption. */
  pickFile(): void {
    this.fileInput()?.nativeElement.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    if (!file) return;

    this.error.set(null);
    this.caption = '';
    this.file.set(file);
  }

  /** Row trash: discards the draft, or asks before deleting a saved file. */
  removeRow(row: VehicleAttachmentRow | undefined): void {
    if (!row) return;

    if (row.draft) this.discardDraft();
    else this.askDelete(row.item);
  }

  /** A dialog of this list closed (cancel, close button, Escape): bring the host modal back. */
  onOverlayOpenChange(open: boolean): void {
    if (!open) this.restoreHost();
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
    this.openOverlay(this.previewOpen);

    if (this.previews.has(item.id)) return;

    const url = await this.fetch(item, async (blob) => blobToDataUrl(blob), true);

    if (url) {
      this.previews.set(item.id, url);
      this.previewUrl.set(url);
    } else if (this.previewOpen()) {
      this.previewOpen.set(false);
      this.restoreHost();
    }
  }

  async download(item: VehicleAttachment): Promise<void> {
    await this.fetch(item, async (blob) => saveFile(blob, item.fileName));
  }

  askDelete(item: VehicleAttachment): void {
    this.facade.clearMutation();
    this.deleteTarget.set(item);
    this.openOverlay(this.confirmDeleteOpen);
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (target) {
      this.previews.delete(target.id);
      this.facade.mutate({ kind: 'deleteAttachment', id: target.id });
    }
  }

  private discardDraft(): void {
    this.file.set(null);
    this.caption = '';

    const input = this.fileInput()?.nativeElement;

    if (input) input.value = '';
  }

  private swapState(): ModalSwapState {
    return this.hostSwap() ?? this.ownSwap;
  }

  private openOverlay(overlayOpen: WritableSignal<boolean>): void {
    swapToOverlayModal({
      underlyingOpen: this.hostModalOpen() ?? undefined,
      overlayOpen,
      swapState: this.swapState(),
    });
  }

  private restoreHost(): void {
    const host = this.hostModalOpen();

    if (host) restoreUnderlyingModal({ underlyingOpen: host, swapState: this.swapState() });
  }

  /**
   * A failed upload, preview or download: inline above the list inside a form dialog (the user retries there), a
   * toast on a page (no dialog).
   */
  private showError(message: string): void {
    if (this.hostModalOpen()) this.error.set(message);
    else this.notify.error(message);
  }

  /** Spools the file and hands its content to `use` (errors show above the list, or as a toast on a page). */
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
      this.showError(billingDownloadErrorMessage(error));

      return null;
    } finally {
      this.loadingId.set(null);
    }
  }
}
