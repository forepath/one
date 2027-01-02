import { ChangeDetectionStrategy, Component, effect, model, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

/** Signers decline a document with a reason, which ends the signing for everybody. */
@Component({
  selector: 'framework-signing-decline-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './signing-decline-dialog.component.html',
})
export class SigningDeclineDialogComponent {
  readonly open = model.required<boolean>();
  /** The reason without spaces around it. */
  readonly declined = output<string>();

  readonly reason = signal('');

  readonly title = $localize`:@@documents-signing-declineTitle:Decline document`;
  readonly reasonLabel = $localize`:@@documents-signing-declineReason:Reason`;

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.reason.set(''));
    });
  }

  submit(): void {
    const reason = this.reason().trim();

    if (!reason) return;

    this.open.set(false);
    this.declined.emit(reason);
  }
}
