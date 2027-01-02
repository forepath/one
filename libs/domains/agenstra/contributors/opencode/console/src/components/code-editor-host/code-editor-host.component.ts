import {
  ChangeDetectionStrategy,
  Component,
  type OnInit,
  ViewContainerRef,
  inject,
  input,
  inputBinding,
  model,
  output,
  outputBinding,
  viewChild,
} from '@angular/core';
import { CODE_EDITOR } from '@forepath/agenstra/frontend/util-contributor-host';

/** The code editor of the console for a file of the configuration. */
@Component({
  selector: 'opencode-code-editor-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './code-editor-host.component.html',
})
export class CodeEditorHostComponent implements OnInit {
  private readonly loadEditor = inject(CODE_EDITOR);
  private readonly slot = viewChild.required('editor', { read: ViewContainerRef });

  readonly filePath = input.required<string>();
  readonly text = input.required<string>();
  readonly isDirty = input(false);
  readonly saving = input(false);
  readonly autosaveEnabled = model(false);

  readonly contentChange = output<string>();
  readonly saveRequest = output<void>();

  ngOnInit(): void {
    void this.showEditor();
  }

  private async showEditor(): Promise<void> {
    const editor = await this.loadEditor();

    this.slot().createComponent(editor, {
      bindings: [
        inputBinding('filePath', this.filePath),
        inputBinding('fileType', () => 'text'),
        inputBinding('text', this.text),
        inputBinding('isDirty', this.isDirty),
        inputBinding('autosaveEnabled', this.autosaveEnabled),
        inputBinding('showSaveActions', () => true),
        inputBinding('showDownload', () => false),
        inputBinding('saving', this.saving),
        inputBinding('autosaveCheckId', () => 'layerFileAutosaveCheckbox'),
        outputBinding<string>('contentChange', (value) => this.contentChange.emit(value)),
        outputBinding<void>('saveRequest', () => this.saveRequest.emit()),
        outputBinding<boolean>('autosaveEnabledChange', (enabled) => this.autosaveEnabled.set(enabled)),
      ],
    });
  }
}
