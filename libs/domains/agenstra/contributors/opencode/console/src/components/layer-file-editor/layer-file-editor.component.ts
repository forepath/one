import { ChangeDetectionStrategy, Component, type OnInit, computed, inject, input } from '@angular/core';
import {
  FpcAlertComponent,
  FpcEmptyStateComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';

import { CodeEditorHostComponent } from '../code-editor-host/code-editor-host.component';
import { LayerFileTreeComponent } from '../layer-file-tree/layer-file-tree.component';

import { LayerFileEditorStore } from './layer-file-editor.store';

/** Files of a level: the tree and next to it the open file. */
@Component({
  selector: 'opencode-layer-file-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CodeEditorHostComponent,
    FpcAlertComponent,
    FpcEmptyStateComponent,
    FpcSpinnerComponent,
    LayerFileTreeComponent,
  ],
  providers: [LayerFileEditorStore],
  templateUrl: './layer-file-editor.component.html',
  styleUrl: './layer-file-editor.component.scss',
})
export class LayerFileEditorComponent implements OnInit {
  protected readonly store = inject(LayerFileEditorStore);

  readonly scope = input.required<'global' | 'workspace'>();
  readonly clientId = input<string | null>(null);
  readonly path = input.required<string>();

  protected readonly displayPath = computed(() => this.store.selectedPath() ?? (this.path().trim() || '.'));

  ngOnInit(): void {
    this.store.start({ scope: this.scope(), clientId: this.clientId() }, this.path());
  }
}
