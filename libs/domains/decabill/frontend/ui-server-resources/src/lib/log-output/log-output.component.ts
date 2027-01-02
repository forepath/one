import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
} from '@angular/core';

import type { LogToken } from '../types/log-token.types';
import { highlightLogLine } from '../utils/log-highlight.utils';

/** So close to the end still counts as being there. */
const END_THRESHOLD_PX = 32;

/**
 * Read-only, highlighted output of a command or a log. The text is split into tokens and rendered as text nodes, never
 * interpreted as HTML.
 */
@Component({
  selector: 'decabill-log-output',
  templateUrl: './log-output.component.html',
  styleUrl: './log-output.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogOutputComponent {
  private readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');

  /** As one text, or as the lines of it. */
  readonly text = input<string | readonly string[]>('');
  /** `error`: the whole output is an error stream (no token colours, danger colour). */
  readonly tone = input<'default' | 'error'>('default');
  /** `panel`: fills the panel around it, without a background of its own. */
  readonly look = input<'box' | 'panel'>('box');
  /** Lines arrive while it is open: they are announced, and the end stays in view until somebody scrolls up. */
  readonly live = input(false, { transform: booleanAttribute });
  readonly ariaLabel = input<string | null>(null);

  readonly lines = computed<LogToken[][]>(() => {
    const text = this.text();

    if (typeof text !== 'string') return text.map((line) => highlightLogLine(line));

    const trimmed = text.replace(/\n$/, '');

    return trimmed ? trimmed.split('\n').map((line) => highlightLogLine(line)) : [];
  });

  private isAtEnd = true;

  constructor() {
    afterRenderEffect(() => {
      this.lines();

      const viewport = this.viewport()?.nativeElement;

      if (this.live() && this.isAtEnd && viewport) viewport.scrollTop = viewport.scrollHeight;
    });
  }

  rememberPosition({ scrollHeight, scrollTop, clientHeight }: HTMLElement): void {
    this.isAtEnd = scrollHeight - scrollTop - clientHeight <= END_THRESHOLD_PX;
  }
}
