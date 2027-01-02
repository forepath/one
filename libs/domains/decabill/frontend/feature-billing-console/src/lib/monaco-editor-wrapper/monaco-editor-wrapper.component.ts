import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FpcCodeEditorComponent } from '@forepath/shared/frontend/ui-code-editor';

/** The shared code editor with the texts of this console. */
@Component({
  selector: 'framework-monaco-editor-wrapper',
  standalone: true,
  imports: [FpcCodeEditorComponent],
  templateUrl: './monaco-editor-wrapper.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-block' },
})
export class MonacoEditorWrapperComponent {
  readonly value = input<string>('');
  readonly language = input<string>('plaintext');
  readonly readOnly = input<boolean>(false);
  readonly editorHeight = input<string>('20rem');

  readonly valueChange = output<string>();
}
