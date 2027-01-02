import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';

import { originTitle } from '../../labels/container-resources.labels';
import type { ContainerManagerComposeEditor } from '../../types/container-manager.types';
import { isComposeNameValid } from '../../utils/container-resources.utils';
import { ComposeFileFieldsComponent } from '../compose-file-fields/compose-file-fields.component';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';

import { ComposeEditorStore } from './compose-editor.store';

/** Files of a compose project: a new one, or an existing one that is changed. */
@Component({
  selector: 'decabill-container-compose-editor',
  imports: [
    ComposeFileFieldsComponent,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
  ],
  templateUrl: './compose-editor.component.html',
  styleUrl: './compose-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposeEditorComponent {
  private readonly tab = inject(ContainerManagerTabStore);
  protected readonly editor = inject(ComposeEditorStore);

  /** What is open in the editor. */
  readonly project = input.required<ContainerManagerComposeEditor>();

  protected readonly newComposeLabel = $localize`:@@container-manager-newCompose:New compose project`;
  protected readonly originText = computed(() => originTitle(this.editor.origin() ?? ''));
  protected readonly saving = computed(() => this.tab.isPending('compose', this.project().name ?? 'new'));
  protected readonly canSave = computed(
    () =>
      !this.saving() &&
      !!this.editor.yaml().trim() &&
      (this.project().name !== null || isComposeNameValid(this.editor.name())),
  );
}
