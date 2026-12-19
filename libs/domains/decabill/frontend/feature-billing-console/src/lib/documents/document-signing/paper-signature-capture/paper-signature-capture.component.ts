import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type {
  DocumentSigningField,
  DocumentSigningFieldArea,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';

import { PdfJsLoader, type PdfJsDocument } from '../../shared/pdfjs-loader';
import { cropSignatureFromCanvas } from '../../shared/signature-image.util';

/** Accepted scans (sniffed again by the server) and their size limit. */
export const PAPER_SCAN_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
export const PAPER_SCAN_MAX_BYTES = 15 * 1024 * 1024;
/** Width scan pages are rendered at for cropping (enough resolution for a clean signature). */
const SCAN_RENDER_WIDTH = 1600;
/** Smallest crop box (normalized edge). */
const MIN_BOX = 0.02;

export type PaperCropKind = 'signature' | 'initials';

/** Crop box on a scan page (normalized 0..1 of the page, `page` 1-based). */
export interface PaperCropBox {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Result of the capture: the scan and the signature (and initials) cropped from it. */
export interface PaperSignatureCapture {
  scan: File;
  signatureImage: string;
  initialsImage: string | null;
}

/** Box around a field area with some margin (signatures often run over the line). */
export function cropBoxAround(area: DocumentSigningFieldArea | undefined, fallbackPage = 1): PaperCropBox {
  if (!area) {
    return { page: fallbackPage, x: 0.55, y: 0.75, w: 0.35, h: 0.1 };
  }

  const marginX = area.w * 0.15;
  const marginY = area.h * 0.35;
  const x = Math.max(0, area.x - marginX);
  const y = Math.max(0, area.y - marginY);

  return {
    page: area.page,
    x,
    y,
    w: Math.min(1 - x, area.w + marginX * 2),
    h: Math.min(1 - y, area.h + marginY * 2),
  };
}

/** Clamps a moved / resized box into the page. */
export function clampCropBox(box: PaperCropBox): PaperCropBox {
  const w = Math.min(1, Math.max(MIN_BOX, box.w));
  const h = Math.min(1, Math.max(MIN_BOX, box.h));

  return { page: box.page, w, h, x: Math.min(1 - w, Math.max(0, box.x)), y: Math.min(1 - h, Math.max(0, box.y)) };
}

interface DragState {
  kind: PaperCropKind;
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  start: PaperCropBox;
}

/**
 * Paper signature: the signer printed the document, signed by hand and scanned it. The scan (PDF, JPEG or PNG) is
 * rendered in the browser; crop boxes start on the party's signature (and initials) field areas and can be moved and
 * resized; the cropped region is cleaned (paper background removed) and previewed. Emits the scan plus the PNGs.
 */
@Component({
  selector: 'framework-paper-signature-capture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcAlertComponent, FpcButtonComponent, FpcFormFieldComponent, FpcItemCardComponent, FpcSpinnerComponent],
  templateUrl: './paper-signature-capture.component.html',
  styleUrl: './paper-signature-capture.component.scss',
})
export class PaperSignatureCaptureComponent {
  private readonly loader = inject(PdfJsLoader);

  /** Control id prefix (unique per page). */
  readonly idPrefix = input('paperSignature');
  /** Own fields of the party (signature / initials areas position the crop boxes). */
  readonly fields = input<readonly DocumentSigningField[]>([]);
  readonly disabled = input(false);
  /** The capture is complete (scan + signature, + initials when needed) or was reset (null). */
  readonly captureChange = output<PaperSignatureCapture | null>();

  private readonly pageCanvas = viewChild<ElementRef<HTMLCanvasElement>>('pageCanvas');
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');

  readonly needsInitials = computed(() => this.fields().some((field) => field.type === 'initials'));
  readonly kinds = computed<PaperCropKind[]>(() => (this.needsInitials() ? ['signature', 'initials'] : ['signature']));

  readonly file = signal<File | null>(null);
  readonly fileError = signal<string | null>(null);
  readonly rendering = signal(false);
  readonly pageCount = signal(0);
  readonly currentPage = signal(1);
  readonly activeKind = signal<PaperCropKind>('signature');
  readonly boxes = signal<Record<PaperCropKind, PaperCropBox>>({
    signature: cropBoxAround(undefined),
    initials: cropBoxAround(undefined),
  });
  readonly previews = signal<Record<PaperCropKind, string | null>>({ signature: null, initials: null });
  readonly pageNumbers = computed(() => Array.from({ length: this.pageCount() }, (_, index) => index + 1));
  readonly complete = computed(
    () => !!this.file() && !!this.previews().signature && (!this.needsInitials() || !!this.previews().initials),
  );

  readonly kindLabels: Record<PaperCropKind, string> = {
    signature: $localize`:@@featureDocumentSigning-paperSignatureBox:Signature`,
    initials: $localize`:@@featureDocumentSigning-paperInitialsBox:Initials`,
  };
  readonly boxAriaLabel = $localize`:@@featureDocumentSigning-paperBoxAria:Crop box: drag to move, drag the corner to resize, or use the arrow keys (Shift + arrows resize)`;
  readonly pageLabel = (page: number, total: number) =>
    $localize`:@@featureDocumentSigning-paperPage:Page ${page}:page: of ${total}:total:`;

  private document: PdfJsDocument | null = null;
  private image: HTMLCanvasElement | null = null;
  private readonly renderedPages = new Map<number, HTMLCanvasElement>();
  private drag: DragState | null = null;
  private loadRun = 0;

  constructor() {
    // Crop boxes start on the field areas of the party (once fields are known).
    effect(() => {
      const fields = this.fields();
      const signatureArea = fields.find((field) => field.type === 'signature')?.areas[0];
      const initialsArea = fields.find((field) => field.type === 'initials')?.areas[0];

      this.boxes.set({ signature: cropBoxAround(signatureArea), initials: cropBoxAround(initialsArea) });
    });
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    await this.load(file);
  }

  /** Loads and renders a scan (exposed for tests). */
  async load(file: File | null): Promise<void> {
    const run = ++this.loadRun;

    this.reset();

    if (!file) return;

    if (!PAPER_SCAN_TYPES.includes(file.type) || file.size > PAPER_SCAN_MAX_BYTES) {
      this.fileError.set(
        $localize`:@@featureDocumentSigning-paperFileInvalid:Choose a PDF, JPEG or PNG file of up to 15 MB.`,
      );

      return;
    }

    this.rendering.set(true);

    try {
      if (file.type === 'application/pdf') {
        const document = await this.loader.open(await file.arrayBuffer());

        if (run !== this.loadRun) {
          await document.destroy();

          return;
        }

        this.document = document;
        this.pageCount.set(document.numPages);
      } else {
        this.image = await this.renderImage(file);
        this.pageCount.set(1);
      }

      this.file.set(file);
      // Boxes on pages the scan does not have move to its last page.
      this.boxes.update((boxes) => ({
        signature: { ...boxes.signature, page: Math.min(boxes.signature.page, this.pageCount()) },
        initials: { ...boxes.initials, page: Math.min(boxes.initials.page, this.pageCount()) },
      }));
      await this.showPage(this.boxes().signature.page);
      await this.cropAll();
    } catch {
      this.fileError.set(
        $localize`:@@featureDocumentSigning-paperFileUnreadable:The scan could not be read. Try another file.`,
      );
      this.file.set(null);
    } finally {
      if (run === this.loadRun) this.rendering.set(false);
    }
  }

  async selectKind(kind: string | null): Promise<void> {
    const next = (kind as PaperCropKind) ?? 'signature';

    this.activeKind.set(next);
    await this.showPage(this.boxes()[next].page);
  }

  async selectPage(page: number): Promise<void> {
    // The active box moves along to the chosen page.
    this.boxes.update((boxes) => ({ ...boxes, [this.activeKind()]: { ...boxes[this.activeKind()], page } }));
    await this.showPage(page);
    await this.crop(this.activeKind());
  }

  onBoxPointerDown(event: PointerEvent, kind: PaperCropKind, mode: 'move' | 'resize'): void {
    if (this.disabled()) return;

    (event.target as Element).setPointerCapture?.(event.pointerId);
    this.activeKind.set(kind);
    this.drag = { kind, mode, startX: event.clientX, startY: event.clientY, start: this.boxes()[kind] };
    event.preventDefault();
    event.stopPropagation();
  }

  onStagePointerMove(event: PointerEvent): void {
    const drag = this.drag;
    const rect = this.stage()?.nativeElement.getBoundingClientRect();

    if (!drag || !rect?.width || !rect.height) return;

    const dx = (event.clientX - drag.startX) / rect.width;
    const dy = (event.clientY - drag.startY) / rect.height;
    const next =
      drag.mode === 'move'
        ? { ...drag.start, x: drag.start.x + dx, y: drag.start.y + dy }
        : { ...drag.start, w: drag.start.w + dx, h: drag.start.h + dy };

    this.boxes.update((boxes) => ({ ...boxes, [drag.kind]: clampCropBox(next) }));
    event.preventDefault();
  }

  async onStagePointerUp(): Promise<void> {
    const drag = this.drag;

    if (!drag) return;

    this.drag = null;
    await this.crop(drag.kind);
  }

  /** Keyboard: arrows move the box, Shift + arrows resize it (1 % steps). */
  async onBoxKeydown(event: KeyboardEvent, kind: PaperCropKind): Promise<void> {
    const step = 0.01;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = delta[event.key];

    if (!move || this.disabled()) return;

    event.preventDefault();

    const box = this.boxes()[kind];
    const next = event.shiftKey
      ? { ...box, w: box.w + move[0], h: box.h + move[1] }
      : { ...box, x: box.x + move[0], y: box.y + move[1] };

    this.boxes.update((boxes) => ({ ...boxes, [kind]: clampCropBox(next) }));
    await this.crop(kind);
  }

  private reset(): void {
    void this.document?.destroy();
    this.document = null;
    this.image = null;
    this.renderedPages.clear();
    this.file.set(null);
    this.fileError.set(null);
    this.pageCount.set(0);
    this.currentPage.set(1);
    this.previews.set({ signature: null, initials: null });
    this.captureChange.emit(null);
  }

  private async showPage(page: number): Promise<void> {
    this.currentPage.set(page);

    const source = await this.renderPage(page);
    const target = this.pageCanvas()?.nativeElement;
    const context = target?.getContext('2d');

    if (!source || !target || !context) return;

    target.width = source.width;
    target.height = source.height;
    context.drawImage(source, 0, 0);
  }

  private async renderPage(page: number): Promise<HTMLCanvasElement | null> {
    if (this.image) return this.image;

    const cached = this.renderedPages.get(page);

    if (cached) return cached;

    if (!this.document) return null;

    const pdfPage = await this.document.getPage(page);
    const base = pdfPage.getViewport({ scale: 1 });
    const viewport = pdfPage.getViewport({ scale: SCAN_RENDER_WIDTH / base.width });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');

    if (!context) return null;

    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    // White background: scans with transparency must not turn into ink when cleaned.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await pdfPage.render({ canvasContext: context, viewport, canvas }).promise;
    this.renderedPages.set(page, canvas);

    return canvas;
  }

  private async renderImage(file: File): Promise<HTMLCanvasElement> {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, SCAN_RENDER_WIDTH / bitmap.width);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');

    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    if (context) {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    }

    return canvas;
  }

  private async cropAll(): Promise<void> {
    for (const kind of this.kinds()) {
      await this.crop(kind, false);
    }

    this.emit();
  }

  private async crop(kind: PaperCropKind, emit = true): Promise<void> {
    const box = this.boxes()[kind];
    const canvas = await this.renderPage(box.page);

    if (!canvas) return;

    const image = cropSignatureFromCanvas(canvas, box);

    this.previews.update((previews) => ({ ...previews, [kind]: image }));

    if (emit) this.emit();
  }

  private emit(): void {
    const file = this.file();
    const previews = this.previews();

    this.captureChange.emit(
      file && this.complete() && previews.signature
        ? {
            scan: file,
            signatureImage: previews.signature,
            initialsImage: this.needsInitials() ? previews.initials : null,
          }
        : null,
    );
  }
}
