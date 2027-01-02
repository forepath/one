import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
  type OnInit,
} from '@angular/core';
import {
  FpcButtonComponent,
  FpcSpinnerComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';

import { EDITOR_STORES } from '../../constants/editor-stores.constants';
import type { ConfigurationLayer, OpencodeConfigDto } from '../../types/configuration.types';
import type { EditorPresentation } from '../../types/editor.types';
import { AgentsSectionComponent } from '../agents-section/agents-section.component';
import { CommandsSectionComponent } from '../commands-section/commands-section.component';
import { CompactionSectionComponent } from '../compaction-section/compaction-section.component';
import { EditorNoticesComponent } from '../editor-notices/editor-notices.component';
import { EgressSectionComponent } from '../egress-section/egress-section.component';
import { FormattersSectionComponent } from '../formatters-section/formatters-section.component';
import { GeneralSectionComponent } from '../general-section/general-section.component';
import { McpRuntimeStore } from '../mcp-runtime/mcp-runtime.store';
import { McpSectionComponent } from '../mcp-section/mcp-section.component';
import { MessageFiltersSectionComponent } from '../message-filters-section/message-filters-section.component';
import { ModelsSectionComponent } from '../models-section/models-section.component';
import { OverridesSectionComponent } from '../overrides-section/overrides-section.component';
import { PermissionsSectionComponent } from '../permissions-section/permissions-section.component';
import { PluginsSectionComponent } from '../plugins-section/plugins-section.component';
import { ProvidersSectionComponent } from '../providers-section/providers-section.component';
import { RawConfigurationComponent } from '../raw-configuration/raw-configuration.component';
import { ReferencesSectionComponent } from '../references-section/references-section.component';
import { SkillsSectionComponent } from '../skills-section/skills-section.component';
import { WarmingSectionComponent } from '../warming-section/warming-section.component';
import { WebsearchSectionComponent } from '../websearch-section/websearch-section.component';

import { DraftStore } from './draft.store';
import { EditorContextStore } from './editor-context.store';
import { EditorSessionStore } from './editor-session.store';
import { LocksStore } from './locks.store';

/** Editor for the configuration of all environments, of a workspace or of one environment. */
@Component({
  selector: 'opencode-configuration-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.agent-config-editor--page]': "presentation() === 'page'" },
  imports: [
    EditorNoticesComponent,
    FpcButtonComponent,
    FpcSpinnerComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    RawConfigurationComponent,
    GeneralSectionComponent,
    ModelsSectionComponent,
    ProvidersSectionComponent,
    McpSectionComponent,
    SkillsSectionComponent,
    CommandsSectionComponent,
    PluginsSectionComponent,
    AgentsSectionComponent,
    ReferencesSectionComponent,
    PermissionsSectionComponent,
    EgressSectionComponent,
    MessageFiltersSectionComponent,
    WebsearchSectionComponent,
    CompactionSectionComponent,
    FormattersSectionComponent,
    WarmingSectionComponent,
    OverridesSectionComponent,
  ],
  providers: EDITOR_STORES,
  templateUrl: './configuration-editor.component.html',
  styleUrl: './configuration-editor.component.scss',
})
export class ConfigurationEditorComponent implements OnInit {
  readonly layer = input.required<ConfigurationLayer>();
  readonly clientId = input<string | null>(null);
  readonly agentId = input<string | null>(null);
  readonly presentation = input<EditorPresentation>('page');
  readonly saved = output<OpencodeConfigDto>();
  /** Somebody wants to open a file of this level. */
  readonly editPathFile = output<string>();
  readonly openExternalUrl = output<string>();
  /** Loads, saves and knows what is not saved. Pages use it for the buttons of their header. */
  readonly session = inject(EditorSessionStore);
  readonly draft = inject(DraftStore);
  protected readonly context = inject(EditorContextStore);
  protected readonly locks = inject(LocksStore);
  protected readonly settingsTab = signal('general');

  constructor() {
    const runtime = inject(McpRuntimeStore);

    inject(DestroyRef).onDestroy(() => runtime.stopConfigSyncPoll());
    this.context.connect({
      layer: this.layer,
      clientId: this.clientId,
      agentId: this.agentId,
      presentation: this.presentation,
      saved: (configuration) => this.saved.emit(configuration),
      editPathFile: (path) => this.editPathFile.emit(path),
      openExternalUrl: (url) => this.openExternalUrl.emit(url),
    });
  }

  ngOnInit(): void {
    this.session.load();
  }
}
