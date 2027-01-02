import {
  DestroyRef,
  Directive,
  inject,
  input,
  inputBinding,
  model,
  type OnInit,
  outputBinding,
  ViewContainerRef,
} from '@angular/core';

import { CODE_EDITOR } from '../constants/host-services.tokens';

/**
 * Shows the code editor of the console:
 * `<ng-container decabillCodeEditor [(value)]="yaml" language="yaml" height="24rem" />`.
 */
@Directive({ selector: 'ng-container[decabillCodeEditor]' })
export class CodeEditorDirective implements OnInit {
  private readonly loadEditor = inject(CODE_EDITOR);
  private readonly container = inject(ViewContainerRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly value = model('');
  readonly language = input('plaintext');
  readonly readOnly = input(false);
  readonly height = input('20rem');

  ngOnInit(): void {
    void this.showEditor();
  }

  private async showEditor(): Promise<void> {
    const editor = await this.loadEditor();

    if (this.destroyRef.destroyed) return;

    this.container.createComponent(editor, {
      bindings: [
        inputBinding('value', this.value),
        inputBinding('language', this.language),
        inputBinding('readOnly', this.readOnly),
        inputBinding('editorHeight', this.height),
        outputBinding<string>('valueChange', (value) => this.value.set(value)),
      ],
    });
  }
}
