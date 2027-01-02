import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import { LocksStore } from '../configuration-editor/locks.store';

/** Heading of a list, with the lock for the whole list. */
@Component({
  // The heading itself stays in the template that uses it.
  selector: 'h3[opencodeLockHeading]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lock-heading.component.html',
})
export class LockHeadingComponent {
  /** What the lock is about, like `/commands`. */
  readonly opencodeLockHeading = input.required<string>();
  protected readonly locks = inject(LocksStore);
}
