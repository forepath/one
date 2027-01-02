import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FpcAlertComponent, FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { EditorSessionStore } from '../configuration-editor/editor-session.store';

/** What applies to the whole configuration: errors, locks and entries of higher levels. */
@Component({
  selector: 'opencode-editor-notices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcAlertComponent, FpcButtonComponent],
  templateUrl: './editor-notices.component.html',
  styleUrl: './editor-notices.component.scss',
})
export class EditorNoticesComponent {
  protected readonly context = inject(EditorContextStore);
  protected readonly draft = inject(DraftStore);
  protected readonly session = inject(EditorSessionStore);
}
