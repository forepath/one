import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  forwardRef,
  input,
  signal,
  viewChildren,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

const DEFAULT_CODE_LENGTH = 6;

/**
 * One-time-code input migrated from `identity/frontend/feature-auth`. Accepts alphanumeric
 * characters, supports paste of a full code, and exposes the joined value through
 * `ControlValueAccessor`.
 *
 * Labels are plain inputs rather than `$localize` messages so each consuming app keeps
 * ownership of its own translation catalogue.
 */
@Component({
  selector: 'fpc-otp-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-otp-input' },
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => FpcOtpInputComponent),
      multi: true,
    },
  ],
  template: `
    <div
      class="otp-input d-flex align-items-center gap-2"
      [class.otp-input--long]="codeLength() > 6"
      (paste)="onPaste($event)"
      (focusout)="onBlur($event)"
    >
      <div
        class="otp-input__digits d-flex gap-1"
        [class.otp-input__digits--invalid]="invalid()"
        role="group"
        [attr.aria-label]="ariaLabel()"
      >
        @for (index of digits(); track index) {
          @if (separatorBefore().has(index)) {
            <span class="otp-input__separator" aria-hidden="true">-</span>
          }
          <input
            #digitInput
            [attr.id]="index === 0 ? controlId() : null"
            type="text"
            inputmode="text"
            pattern="[A-Z0-9]*"
            maxlength="1"
            autocomplete="one-time-code"
            class="form-control text-center otp-digit"
            [attr.aria-invalid]="invalid()"
            [attr.aria-label]="ariaLabelFor(index)"
            [value]="digitAt(index)"
            [readonly]="isDisabled()"
            (input)="onInput($event, index)"
            (keydown)="onKeydown($event, index)"
          />
        }
      </div>
      @if (invalid()) {
        <i class="bi bi-exclamation-circle text-danger otp-input__error-icon" aria-hidden="true"></i>
        <span class="visually-hidden">{{ invalidText() }}</span>
      }
    </div>
  `,
  styleUrl: './otp-input.component.scss',
})
export class FpcOtpInputComponent implements ControlValueAccessor {
  readonly length = input(DEFAULT_CODE_LENGTH);
  /**
   * Optional grouping, e.g. `[5, 5]` for `XXXXX-XXXXX` backup codes: overrides `length` with the sum and draws a
   * separator between the groups. The value stays the joined characters without separators.
   */
  readonly groups = input<readonly number[] | null>(null);
  readonly invalid = input(false);
  readonly disabled = input(false);
  readonly invalidText = input('Invalid verification code');
  /** `{index}` and `{total}` are replaced with the 1-based position and the code length. */
  readonly ariaLabelTemplate = input('Character {index} of {total}');
  /** Name of the digit group (use the visible label's text), so the code is announced as e.g. "Code, character 1 of 6". */
  readonly ariaLabel = input<string | null>(null);
  /** Id of the first digit: point an `fpc-form-field` `forId` / label `for` at it so clicking the label focuses the code. */
  readonly controlId = input<string | null>(null);

  private readonly digitInputs = viewChildren<ElementRef<HTMLInputElement>>('digitInput');
  private readonly internalValue = signal('');
  private readonly cvaDisabled = signal(false);
  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  /** Effective code length (`groups` sum, else `length`). */
  protected readonly codeLength = computed(() => {
    const groups = this.groups();

    return groups && groups.length > 0 ? groups.reduce((sum, size) => sum + size, 0) : this.length();
  });
  protected readonly digits = computed(() => Array.from({ length: this.codeLength() }, (_, index) => index));
  /** Digit indexes that start a new group (a separator is drawn before them). */
  protected readonly separatorBefore = computed(() => {
    const starts = new Set<number>();
    let offset = 0;

    for (const size of (this.groups() ?? []).slice(0, -1)) {
      offset += size;
      starts.add(offset);
    }

    return starts;
  });
  protected readonly isDisabled = computed(() => this.disabled() || this.cvaDisabled());

  get value(): string {
    return this.internalValue();
  }

  writeValue(value: string | null): void {
    this.internalValue.set(this.normalise(value ?? ''));
    this.syncInputsFromValue();
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.cvaDisabled.set(isDisabled);
  }

  protected digitAt(index: number): string {
    return this.internalValue()[index] ?? '';
  }

  protected ariaLabelFor(index: number): string {
    return this.ariaLabelTemplate()
      .replace('{index}', String(index + 1))
      .replace('{total}', String(this.codeLength()));
  }

  protected onInput(event: Event, index: number): void {
    const target = event.target as HTMLInputElement;
    const raw = this.normalise(target.value);
    const codeLength = this.codeLength();

    if (raw.length >= codeLength) {
      this.commit(raw.slice(0, codeLength));
      this.syncInputsFromValue();
      this.focusInput(codeLength - 1);

      return;
    }

    if (raw.length === 1) {
      const current = this.internalValue();

      this.commit((current.slice(0, index) + raw + current.slice(index + 1)).slice(0, codeLength));
      target.value = raw;

      if (index < codeLength - 1) {
        this.focusInput(index + 1);
      }
    } else if (raw.length === 0) {
      const current = this.internalValue();

      this.commit(current.slice(0, index) + current.slice(index + 1));
    }
  }

  protected onKeydown(event: KeyboardEvent, index: number): void {
    if (event.key === 'Backspace' && !this.digitAt(index) && index > 0) {
      this.focusInput(index - 1);
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      this.focusInput(index - 1);
    } else if (event.key === 'ArrowRight' && index < this.codeLength() - 1) {
      event.preventDefault();
      this.focusInput(index + 1);
    }
  }

  protected onPaste(event: ClipboardEvent): void {
    event.preventDefault();
    const pasted = this.normalise(event.clipboardData?.getData('text') ?? '');

    if (pasted.length === 0) {
      return;
    }

    this.commit(pasted);
    this.syncInputsFromValue();
    this.focusInput(Math.min(pasted.length, this.codeLength()) - 1);
  }

  protected onBlur(event: FocusEvent): void {
    const container = event.currentTarget as HTMLElement;
    const relatedTarget = event.relatedTarget as HTMLElement | null;

    if (!relatedTarget || !container.contains(relatedTarget)) {
      this.onTouched();
    }
  }

  private commit(value: string): void {
    const next = value.slice(0, this.codeLength());

    this.internalValue.set(next);
    this.onChange(next);
  }

  private normalise(value: string): string {
    return value
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, this.codeLength());
  }

  private focusInput(index: number): void {
    // The inputs are re-rendered by the value change, so focus on the next macrotask.
    setTimeout(() => {
      this.digitInputs()[index]?.nativeElement.focus();
    }, 0);
  }

  private syncInputsFromValue(): void {
    setTimeout(() => {
      this.digitInputs().forEach((inputRef, index) => {
        inputRef.nativeElement.value = this.digitAt(index);
      });
    }, 0);
  }
}
