import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';

import { isLocalEditorPath } from '../../utils/path-list-value.utils';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { LockHeadingComponent } from '../lock-heading/lock-heading.component';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

import { PluginsStore } from './plugins.store';

/** Plugins and their options. */
@Component({
  selector: 'opencode-plugins-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcListComponent,
    FpcListItemComponent,
    LockHeadingComponent,
    SettingsRowComponent,
  ],
  templateUrl: './plugins-section.component.html',
})
export class PluginsSectionComponent {
  protected readonly context = inject(EditorContextStore);
  protected readonly plugins = inject(PluginsStore);
  protected readonly isLocalEditorPath = isLocalEditorPath;
}
