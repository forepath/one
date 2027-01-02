import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** Stands for a part of the area `profiles` in specs. */
@Component({
  selector: 'framework-reference-part-stub',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReferencePartStubComponent {
  readonly prefix = input<unknown>();
  readonly disabled = input<unknown>();
  readonly requireOrderReference = input<unknown>();
  readonly suggestionScope = input<unknown>();
  readonly value = model<unknown>();
  readonly file = model<unknown>();
  readonly references = input<unknown>();
  readonly heading = input<unknown>();
}
