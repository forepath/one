import { CommonModule, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, TemplateRef, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';

export interface ConfigMapEntryBadge {
  label: string;
  color: 'success' | 'warning' | 'danger' | 'secondary';
}

export interface ConfigMapEntryView {
  key: string;
  summary: string;
  inherited: boolean;
  /** True when local overlay entry is new, updated, or pending delete vs baseline. */
  dirty: boolean;
  /** True when the key existed in baseline but was removed from the current overlay. */
  deleted: boolean;
  /** Extra status badges after Inherited/Removed (e.g. MCP runtime status). */
  badges?: ConfigMapEntryBadge[];
}

/**
 * Expandable keyed-map list for agent configuration structured editors.
 */
@Component({
  selector: 'agenstra-agent-config-map-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    NgTemplateOutlet,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcListComponent,
    FpcListItemComponent,
  ],
  templateUrl: './agent-config-map-list.component.html',
  styleUrl: './agent-config-map-list.component.scss',
})
export class AgentConfigMapListComponent {
  readonly entries = input.required<ConfigMapEntryView[]>();
  readonly entryTemplate = input<TemplateRef<{ $implicit: string; entry: ConfigMapEntryView }> | null>(null);
  /** Optional actions rendered before Edit/Remove (e.g. MCP Authenticate). */
  readonly leadingActionsTemplate = input<TemplateRef<{ $implicit: string; entry: ConfigMapEntryView }> | null>(null);
  readonly disabled = input(false);
  readonly lockInherited = input(true);
  /** When false, the built-in free-text add chrome is omitted (host supplies its own). */
  readonly showAddChrome = input(true);
  readonly emptyLabel = input('No entries yet.');
  readonly addLabel = input($localize`:@@featureAgentConfig-addNameLabel:Name`);
  readonly addPlaceholder = input<string | null>(null);
  readonly ariaLabel = input('Configuration entries');
  readonly draftKey = model('');
  readonly expandedKey = model<string | null>(null);

  readonly add = output<string>();
  readonly remove = output<string>();

  toggle(key: string): void {
    this.expandedKey.set(this.expandedKey() === key ? null : key);
  }

  onAdd(): void {
    const key = this.draftKey().trim();

    if (!key) {
      return;
    }

    this.add.emit(key);
    this.draftKey.set('');
    this.expandedKey.set(key);
  }
}
