import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { FpcAlertComponent } from '../alert/alert.component';
import { FpcProgressComponent } from '../progress/progress.component';

import { checkFiles, type FpcFileRejection } from './file-check.utils';

/**
 * Area that takes files: dropped on it, pasted into it, or chosen in the file dialog. It checks type, size and number,
 * the page uploads them. The content is up to the page. Its button opens the dialog:
 *
 * ```html
 * <fpc-file-drop #files accept="application/pdf,.pdf" [maxBytes]="limit" (picked)="upload($event[0])">
 *   <fpc-button (clicked)="files.browse()">Upload</fpc-button>
 * </fpc-file-drop>
 * ```
 */
@Component({
  selector: 'fpc-file-drop',
  standalone: true,
  imports: [FpcAlertComponent, FpcProgressComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  exportAs: 'fpcFileDrop',
  host: {
    class: 'fpc-file-drop d-block',
    '[class.fpc-file-drop--over]': 'isOver()',
    '(dragenter)': 'onDragOver($event)',
    '(dragover)': 'onDragOver($event)',
    '(dragleave)': 'onDragLeave($event)',
    '(drop)': 'onDrop($event)',
    '(paste)': 'onPaste($event)',
  },
  templateUrl: './file-drop.component.html',
  styleUrl: './file-drop.component.scss',
})
export class FpcFileDropComponent {
  /** Types and endings, as for a file field. */
  readonly accept = input('');
  readonly maxBytes = input<number | null>(null);
  /** With `multiple`: how many files may still be added. */
  readonly maxFiles = input<number | null>(null);
  readonly multiple = input(false, { transform: booleanAttribute });
  /** Also while an upload runs, if the page takes only one at a time. */
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly ariaLabel = input<string | null>(null);
  /** From 0 to 100. */
  readonly progress = input<number | null>(null);
  readonly error = input<string | null>(null);
  readonly testId = input('fpc-file-drop-field');

  /** Files within all limits, never an empty list. */
  readonly picked = output<File[]>();
  readonly rejected = output<FpcFileRejection[]>();

  protected readonly isOver = signal(false);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly limits = computed(() => ({
    accept: this.accept(),
    maxBytes: this.maxBytes(),
    maxFiles: this.multiple() ? this.maxFiles() : 1,
  }));

  /** Opens the file dialog. */
  browse(): void {
    if (!this.disabled()) this.field().nativeElement.click();
  }

  protected onChosen(): void {
    const field = this.field().nativeElement;
    const files = Array.from(field.files ?? []);

    // The same file can be chosen again, for example after an error
    field.value = '';
    this.take(files);
  }

  protected onDragOver(event: DragEvent): void {
    if (this.disabled() || !event.dataTransfer?.types.includes('Files')) return;

    event.preventDefault();
    this.isOver.set(true);
  }

  protected onDragLeave(event: DragEvent): void {
    const isInside = (event.currentTarget as Node | null)?.contains(event.relatedTarget as Node | null) ?? false;

    if (!isInside) this.isOver.set(false);
  }

  protected onDrop(event: DragEvent): void {
    this.isOver.set(false);
    this.takeFrom(event, event.dataTransfer);
  }

  protected onPaste(event: ClipboardEvent): void {
    this.takeFrom(event, event.clipboardData);
  }

  /** Text that is dropped or pasted stays with the field under it. */
  private takeFrom(event: Event, data: DataTransfer | null): void {
    const files = Array.from(data?.files ?? []);

    if (this.disabled() || files.length === 0) return;

    event.preventDefault();
    this.take(files);
  }

  private take(files: readonly File[]): void {
    const { accepted, rejected } = checkFiles(files, this.limits());

    if (rejected.length > 0) this.rejected.emit(rejected);

    if (accepted.length > 0) this.picked.emit(accepted);
  }
}
