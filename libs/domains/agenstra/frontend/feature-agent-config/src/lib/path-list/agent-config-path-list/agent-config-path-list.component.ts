import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';

import { classifyPathListValue, isLocalEditorPath, resolveLayerEditorPath } from '../path-list-value.util';

export interface PathListEntryView {
  value: string;
  inherited: boolean;
  index: number;
  /** True when local overlay entry is new, updated, or pending delete vs baseline. */
  dirty: boolean;
  /** True when the value existed in baseline but was removed from the current overlay. */
  deleted: boolean;
}

/**
 * Heredity-aware list for path/URL string arrays (skills, instructions).
 * Inherited rows are locked; local overlay rows support add/edit/remove and file/URL actions.
 */
@Component({
  selector: 'agenstra-agent-config-path-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcListComponent,
    FpcListItemComponent,
  ],
  templateUrl: './agent-config-path-list.component.html',
  styleUrl: './agent-config-path-list.component.scss',
})
export class AgentConfigPathListComponent {
  readonly entries = input.required<PathListEntryView[]>();
  readonly disabled = input(false);
  readonly emptyLabel = input('No entries yet.');
  readonly addLabel = input($localize`:@@featureAgentConfig-addPathLabel:Path or URL`);
  readonly addPlaceholder = input($localize`:@@featureAgentConfig-addPathPlaceholder:/path or https://...`);
  readonly ariaLabel = input('Path entries');

  readonly add = output<string>();
  readonly entryChange = output<{ index: number; value: string }>();
  readonly remove = output<number>();
  readonly editFile = output<string>();
  readonly openUrl = output<string>();

  readonly draft = signal('');
  /** Local entry index currently showing the inline path editor; null when collapsed. */
  readonly expandedIndex = signal<number | null>(null);

  readonly hasLocalEntries = computed(() => this.entries().some((entry) => !entry.inherited));

  trackEntry(entry: PathListEntryView): string {
    return `${entry.inherited ? 'i' : entry.deleted ? 'd' : 'l'}:${entry.index}:${entry.value}`;
  }

  canOpenUrl(entry: PathListEntryView): boolean {
    return classifyPathListValue(entry.value) === 'url';
  }

  canShowOpenFile(entry: PathListEntryView): boolean {
    return isLocalEditorPath(entry.value);
  }

  onEditFile(entry: PathListEntryView): void {
    if (entry.inherited || this.disabled()) {
      return;
    }

    const resolved = resolveLayerEditorPath(entry.value);

    if (!resolved) {
      return;
    }

    this.editFile.emit(resolved);
  }

  isEditExpanded(entry: PathListEntryView): boolean {
    return !entry.inherited && this.expandedIndex() === entry.index;
  }

  toggleEdit(entry: PathListEntryView): void {
    if (entry.inherited || this.disabled()) {
      return;
    }

    this.expandedIndex.set(this.expandedIndex() === entry.index ? null : entry.index);
  }

  onAdd(): void {
    const value = this.draft().trim();

    if (!value || this.disabled()) {
      return;
    }

    const nextIndex = this.entries().filter((entry) => !entry.inherited).length;

    this.add.emit(value);
    this.draft.set('');
    this.expandedIndex.set(nextIndex);
  }

  onChange(entry: PathListEntryView, value: string): void {
    if (entry.inherited || this.disabled()) {
      return;
    }

    this.entryChange.emit({ index: entry.index, value });
  }

  onRemove(entry: PathListEntryView): void {
    if (entry.inherited || this.disabled()) {
      return;
    }

    if (this.expandedIndex() === entry.index) {
      this.expandedIndex.set(null);
    }

    this.remove.emit(entry.index);
  }
}
