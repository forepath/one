import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  OnDestroy,
  output,
  signal,
  untracked,
} from '@angular/core';

export type FpcToastVariant = 'default' | 'primary' | 'success' | 'danger' | 'warning' | 'info';

const VARIANT_ICONS: Record<FpcToastVariant, string | null> = {
  default: null,
  primary: 'info-circle',
  success: 'check-circle',
  danger: 'exclamation-octagon',
  warning: 'exclamation-triangle',
  info: 'info-circle',
};

/**
 * Transient toast notification. Pair with `fpc-toast-container` for stacking/placement. With a `delay` the toast
 * closes on its own; hovering or focusing it pauses the countdown (WCAG 2.2.1), leaving resumes it with the time
 * that was left.
 */
@Component({
  selector: 'fpc-toast',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fpc-toast',
    '(mouseenter)': 'pause()',
    '(mouseleave)': 'resume()',
    '(focusin)': 'pause()',
    '(focusout)': 'onFocusOut($event)',
  },
  templateUrl: './toast.component.html',
  styleUrl: './toast.component.scss',
})
export class FpcToastComponent implements OnDestroy {
  readonly open = model(true);
  readonly variant = input<FpcToastVariant>('default');
  readonly title = input<string | null>(null);
  readonly message = input<string | null>(null);
  readonly icon = input<string | null>(null);
  readonly dismissible = input(true);
  readonly closeAriaLabel = input('Close notification');
  /** Auto-dismiss delay in milliseconds; `0` keeps the toast until dismissed. */
  readonly delay = input(0);
  /** Pause the auto-dismiss countdown while the toast is hovered or focused. */
  readonly pauseOnHover = input(true);
  /** Label of an optional action button (e.g. "Open"); emits `action`. */
  readonly actionLabel = input<string | null>(null);
  /** Small secondary text next to the title or under the message (e.g. a time or "3×"). */
  readonly meta = input<string | null>(null);

  readonly closed = output<void>();
  readonly action = output<void>();

  /** Countdown paused (hover / focus). */
  protected readonly paused = signal(false);

  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private remainingMs = 0;
  private startedAt = 0;

  constructor() {
    effect(() => {
      const open = this.open();
      const delay = this.delay();

      untracked(() => {
        this.clearTimeout();
        this.remainingMs = open && delay > 0 ? delay : 0;

        if (this.remainingMs > 0 && !this.paused()) {
          this.startTimer();
        }
      });
    });
  }

  /** Stops the countdown (keeps the remaining time). */
  pause(): void {
    if (!this.pauseOnHover() || this.paused()) {
      return;
    }

    this.paused.set(true);

    if (this.timeoutId !== null) {
      this.remainingMs = Math.max(0, this.remainingMs - (Date.now() - this.startedAt));
      this.clearTimeout();
    }
  }

  /** Continues the countdown with the remaining time. */
  resume(): void {
    if (!this.paused()) {
      return;
    }

    this.paused.set(false);

    if (this.open() && this.remainingMs > 0) {
      this.startTimer();
    }
  }

  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    const host = event.currentTarget as HTMLElement | null;

    if (!next || !host?.contains(next)) {
      this.resume();
    }
  }

  protected onAction(): void {
    this.action.emit();
  }

  protected readonly resolvedIcon = computed(() => this.icon() ?? VARIANT_ICONS[this.variant()]);

  protected readonly toastClasses = computed(() => {
    const classes = ['toast', 'show', 'fpc-toast__toast'];
    const variant = this.variant();

    // Card-like for every variant: neutral surface and border; only the icon carries the variant colour.
    if (variant !== 'default') {
      classes.push(`fpc-toast__toast--${variant}`);
    }

    return classes.join(' ');
  });

  ngOnDestroy(): void {
    this.clearTimeout();
  }

  dismiss(): void {
    this.clearTimeout();
    this.open.set(false);
    this.closed.emit();
  }

  private startTimer(): void {
    this.startedAt = Date.now();
    this.timeoutId = setTimeout(() => this.dismiss(), this.remainingMs);
  }

  private clearTimeout(): void {
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }
}
