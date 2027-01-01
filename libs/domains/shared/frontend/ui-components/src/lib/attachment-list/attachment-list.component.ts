import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { FpcButtonComponent } from '../button/button.component';
import type { FpcFileRejection } from '../file-drop/file-check.utils';
import { FpcFileDropComponent } from '../file-drop/file-drop.component';
import { FpcBytesPipe } from '../format/format.pipes';
import {
  FpcListEditorComponent,
  FpcListEditorItemActionsDirective,
  FpcListEditorItemDirective,
} from '../list-editor/list-editor.component';

export interface FpcAttachment {
  readonly id: string;
  readonly fileName: string;
  readonly byteSize: number;
}

/** The files of a record. Adding works by dialog, drop and paste. The page does all requests. */
@Component({
  selector: 'fpc-attachment-list',
  standalone: true,
  imports: [
    FpcButtonComponent,
    FpcBytesPipe,
    FpcFileDropComponent,
    FpcListEditorComponent,
    FpcListEditorItemActionsDirective,
    FpcListEditorItemDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-attachment-list d-block' },
  templateUrl: './attachment-list.component.html',
})
export class FpcAttachmentListComponent<T extends FpcAttachment = FpcAttachment> {
  readonly items = input.required<T[]>();
  /** Files can be added and removed. */
  readonly editable = input(true, { transform: booleanAttribute });
  readonly accept = input('');
  readonly maxBytes = input<number | null>(null);
  readonly label = input.required<string>();
  readonly addLabel = input.required<string>();
  readonly downloadLabel = input.required<string>();
  readonly emptyText = input.required<string>();

  readonly add = output<File[]>();
  readonly rejected = output<FpcFileRejection[]>();
  readonly download = output<T>();
  readonly remove = output<T>();

  protected readonly itemLabel = ({ fileName }: T): string => fileName;
}
