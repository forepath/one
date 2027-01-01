import {
  booleanAttribute,
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  type ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { FpcFormControlComponent } from '../form-control/form-control.component';

/**
 * Short text that becomes a field after a click, such as the title of a dialog. Leaving the field saves it. The field
 * stays open until the new text arrives in `value`, so a failed request loses nothing.
 */
@Component({
  selector: 'fpc-editable-text',
  standalone: true,
  imports: [FormsModule, FpcFormControlComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-editable-text' },
  templateUrl: './editable-text.component.html',
  styleUrl: './editable-text.component.scss',
})
export class FpcEditableTextComponent {
  private readonly injector = inject(Injector);

  readonly value = input.required<string>();
  /** Id of the record. Another one closes the field. */
  readonly recordId = input<string | null>(null);
  readonly editable = input(true, { transform: booleanAttribute });
  readonly saving = input(false, { transform: booleanAttribute });
  readonly ariaLabel = input.required<string>();

  /** A changed text without blanks around it, never empty. */
  readonly save = output<string>();

  protected readonly draft = signal('');
  protected readonly isEditing = linkedSignal({
    source: () => ({ id: this.recordId(), editable: this.editable() }),
    computation: () => false,
  });
  private readonly sent = linkedSignal<string | null, string | null>({
    source: this.recordId,
    computation: () => null,
  });
  private readonly field = viewChild<ElementRef<HTMLElement>>('field');

  constructor() {
    effect(() => {
      const sent = this.sent();
      const value = this.value();

      if (this.saving() || sent === null) return;

      untracked(() => {
        this.sent.set(null);

        if (value.trim() === sent) this.isEditing.set(false);
        else if (this.isEditing()) this.focus();
      });
    });
  }

  protected edit(): void {
    this.draft.set(this.value());
    this.isEditing.set(true);
    this.focus();
  }

  protected onLeave(): void {
    const text = this.draft().trim();

    // The field also loses the focus when saving disables it
    if (!this.isEditing() || this.sent() !== null) return;

    if (!text || text === this.value().trim()) {
      this.isEditing.set(false);

      return;
    }

    this.save.emit(text);
    this.sent.set(text);
  }

  private focus(): void {
    afterNextRender(() => this.field()?.nativeElement.querySelector('input')?.focus(), { injector: this.injector });
  }
}
