import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';

import { SignaturePadMode } from '../../types/signing-fields.types';
import { exportTrimmedPng } from '../../utils/signature-image.utils';

/** Accepted image uploads for a signature (the result is always converted to PNG). */
const UPLOAD_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Captures a signature: drawn with pointer / touch / pen, typed in a handwriting-like font, or uploaded as an image.
 * Emits a trimmed PNG data URL (transparent background) or null when cleared.
 */
@Component({
  selector: 'framework-signature-pad',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
  ],
  templateUrl: './signature-pad.component.html',
  styleUrl: './signature-pad.component.scss',
})
export class SignaturePadComponent implements AfterViewInit {
  /** Prefix of control ids (unique per page). */
  readonly idPrefix = input('signature');
  /** Name suggested for the typed signature. */
  readonly defaultName = input('');
  /** Initials pad: smaller canvas. */
  readonly compact = input(false);
  readonly imageChange = output<string | null>();

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('drawCanvas');
  private readonly typeCanvas = viewChild<ElementRef<HTMLCanvasElement>>('typeCanvas');

  readonly mode = signal<SignaturePadMode>('draw');
  readonly hasInk = signal(false);
  readonly typedName = signal('');
  readonly uploadError = signal(false);
  private drawing = false;
  private last: { x: number; y: number } | null = null;

  ngAfterViewInit(): void {
    this.typedName.set(this.defaultName());
    this.resetCanvas();
  }

  setMode(mode: string | null): void {
    this.mode.set((mode as SignaturePadMode) ?? 'draw');
    this.clear();

    if (mode === 'type') {
      queueMicrotask(() => this.renderTyped());
    }
  }

  onPointerDown(event: PointerEvent): void {
    const canvas = this.canvas()?.nativeElement;

    if (!canvas) return;

    canvas.setPointerCapture?.(event.pointerId);
    this.drawing = true;
    this.last = this.point(event, canvas);
    event.preventDefault();
  }

  onPointerMove(event: PointerEvent): void {
    const canvas = this.canvas()?.nativeElement;
    const context = canvas?.getContext('2d');

    if (!this.drawing || !canvas || !context || !this.last) return;

    const next = this.point(event, canvas);
    const pressure = event.pressure > 0 ? event.pressure : 0.5;

    context.lineWidth = (this.compact() ? 2.2 : 2.8) * (0.6 + pressure);
    context.beginPath();
    context.moveTo(this.last.x, this.last.y);
    context.lineTo(next.x, next.y);
    context.stroke();
    this.last = next;
    this.hasInk.set(true);
    event.preventDefault();
  }

  onPointerUp(): void {
    if (!this.drawing) return;

    this.drawing = false;
    this.last = null;
    this.emitCanvas(this.canvas()?.nativeElement);
  }

  onTypedNameChange(name: string): void {
    this.typedName.set(name);
    this.renderTyped();
  }

  async onUpload(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];

    this.uploadError.set(false);

    if (!file) return;

    if (!UPLOAD_TYPES.includes(file.type) || file.size > UPLOAD_MAX_BYTES) {
      this.uploadError.set(true);

      return;
    }

    try {
      const bitmap = await createImageBitmap(file);
      const canvas = this.canvas()?.nativeElement;
      const context = canvas?.getContext('2d');

      if (!canvas || !context) return;

      this.resetCanvas();

      const scale = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height, 1);
      const width = bitmap.width * scale;
      const height = bitmap.height * scale;

      context.drawImage(bitmap, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      this.hasInk.set(true);
      this.emitCanvas(canvas);
    } catch {
      this.uploadError.set(true);
    }
  }

  clear(): void {
    this.resetCanvas();
    this.hasInk.set(false);
    this.imageChange.emit(null);
  }

  private renderTyped(): void {
    const canvas = this.typeCanvas()?.nativeElement;
    const context = canvas?.getContext('2d');
    const name = this.typedName().trim();

    if (!canvas || !context) return;

    context.clearRect(0, 0, canvas.width, canvas.height);

    if (!name) {
      this.imageChange.emit(null);

      return;
    }

    context.fillStyle = '#141e46';
    context.textBaseline = 'middle';
    context.font = `italic ${this.compact() ? 44 : 64}px "Segoe Script", "Brush Script MT", "Bradley Hand", cursive`;
    context.fillText(name, 16, canvas.height / 2, canvas.width - 32);
    this.emitCanvas(canvas);
  }

  private emitCanvas(canvas: HTMLCanvasElement | undefined): void {
    this.imageChange.emit(canvas ? exportTrimmedPng(canvas) : null);
  }

  private resetCanvas(): void {
    const canvas = this.canvas()?.nativeElement;
    const context = canvas?.getContext('2d');

    if (!canvas || !context) return;

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#141e46';
    context.lineCap = 'round';
    context.lineJoin = 'round';
  }

  private point(event: PointerEvent, canvas: HTMLCanvasElement): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();

    return {
      x: ((event.clientX - rect.left) / (rect.width || 1)) * canvas.width,
      y: ((event.clientY - rect.top) / (rect.height || 1)) * canvas.height,
    };
  }
}
