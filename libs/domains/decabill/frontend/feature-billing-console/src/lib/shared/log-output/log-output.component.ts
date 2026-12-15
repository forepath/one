import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { highlightLogLine, type LogToken } from './log-highlight';

/**
 * Read-only, highlighted command / log output (same highlighting as the Container Manager logs). The text is split
 * into tokens and rendered as text nodes, never interpreted as HTML.
 */
@Component({
  selector: 'framework-log-output',
  standalone: true,
  templateUrl: './log-output.component.html',
  styleUrl: './log-output.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogOutputComponent {
  readonly text = input<string>('');
  /** `error`: the whole output is an error stream (no token colours, danger colour). */
  readonly tone = input<'default' | 'error'>('default');
  readonly ariaLabel = input<string | null>(null);

  readonly lines = computed<LogToken[][]>(() => {
    const text = this.text().replace(/\n$/, '');

    return text ? text.split('\n').map((line) => highlightLogLine(line)) : [];
  });
}
