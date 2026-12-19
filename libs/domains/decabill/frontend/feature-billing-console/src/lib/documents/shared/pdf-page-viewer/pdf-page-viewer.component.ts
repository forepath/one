import { NgTemplateOutlet } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  TemplateRef,
  computed,
  contentChild,
  effect,
  inject,
  input,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import { FpcSpinnerComponent } from '@forepath/shared/frontend/ui-components';

import { PdfJsLoader, type PdfJsDocument } from '../pdfjs-loader';

/** Size of a rendered page in CSS pixels. */
export interface PdfPageSize {
  page: number;
  width: number;
  height: number;
}

/** Context of the per-page overlay template (`<ng-template let-page>`). */
export interface PdfPageOverlayContext {
  $implicit: PdfPageSize;
}

/**
 * Renders the pages of a PDF (pdf.js, canvas per page) with an optional overlay per page (fields, crop boxes): the
 * projected `<ng-template>` is placed over each page at the page's size, so overlays use normalized coordinates.
 */
@Component({
  selector: 'framework-pdf-page-viewer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, FpcSpinnerComponent],
  templateUrl: './pdf-page-viewer.component.html',
  styleUrl: './pdf-page-viewer.component.scss',
})
export class PdfPageViewerComponent implements AfterViewInit, OnDestroy {
  private readonly loader = inject(PdfJsLoader);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Available width of the host (pages never get wider than their container). */
  private readonly availableWidth = signal<number | null>(null);
  private resizeObserver?: ResizeObserver;
  private resizeTimer?: ReturnType<typeof setTimeout>;

  /** PDF bytes. */
  readonly data = input<ArrayBuffer | Uint8Array | null>(null);
  /** Rendered width of a page in CSS pixels. */
  readonly pageWidth = input(720);
  readonly pagesRendered = output<PdfPageSize[]>();
  readonly failed = output<unknown>();

  readonly overlay = contentChild<TemplateRef<PdfPageOverlayContext>>(TemplateRef);
  private readonly canvases = viewChildren<ElementRef<HTMLCanvasElement>>('pageCanvas');

  readonly pages = signal<PdfPageSize[]>([]);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly pageNumbers = computed(() => this.pages().map((page) => page.page));
  /** Rendered page width: the requested width, capped at the host's width. */
  readonly effectiveWidth = computed(() => {
    const available = this.availableWidth();

    return available && available > 0 ? Math.min(this.pageWidth(), Math.floor(available)) : this.pageWidth();
  });

  private document: PdfJsDocument | null = null;
  private renderRun = 0;

  constructor() {
    effect(() => {
      const data = this.data();
      const width = this.effectiveWidth();

      void this.open(data, width);
    });
    effect(() => {
      const canvases = this.canvases();

      if (canvases.length && this.document && canvases.length === this.pages().length) {
        void this.paint(canvases.map((ref) => ref.nativeElement));
      }
    });
  }

  ngAfterViewInit(): void {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    this.resizeObserver = new ResizeObserver(([entry]) => {
      clearTimeout(this.resizeTimer);
      // Debounced: re-rendering every page on each pixel of a drag would be wasteful.
      this.resizeTimer = setTimeout(() => this.availableWidth.set(entry.contentRect.width), 150);
    });
    this.resizeObserver.observe(this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    clearTimeout(this.resizeTimer);
    void this.document?.destroy();
    this.document = null;
  }

  private async open(data: ArrayBuffer | Uint8Array | null, width: number): Promise<void> {
    const run = ++this.renderRun;

    await this.document?.destroy();
    this.document = null;
    this.pages.set([]);
    this.error.set(false);

    if (!data) {
      return;
    }

    this.loading.set(true);

    try {
      const document = await this.loader.open(data);

      if (run !== this.renderRun) {
        await document.destroy();

        return;
      }

      const sizes: PdfPageSize[] = [];

      for (let number = 1; number <= document.numPages; number += 1) {
        const viewport = (await document.getPage(number)).getViewport({ scale: 1 });

        sizes.push({ page: number, width, height: (viewport.height / viewport.width) * width });
      }

      this.document = document;
      this.pages.set(sizes);
      this.pagesRendered.emit(sizes);
    } catch (error) {
      this.error.set(true);
      this.failed.emit(error);
    } finally {
      this.loading.set(false);
    }
  }

  private async paint(canvases: HTMLCanvasElement[]): Promise<void> {
    const document = this.document;
    const run = this.renderRun;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);

    for (const [index, canvas] of canvases.entries()) {
      if (!document || run !== this.renderRun) {
        return;
      }

      const size = this.pages()[index];
      const page = await document.getPage(index + 1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (size.width / base.width) * ratio });
      const context = canvas.getContext('2d');

      if (!context) {
        continue;
      }

      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvasContext: context, viewport, canvas }).promise;
    }
  }
}
