import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { JsonObject } from '@forepath/agenstra/shared/util-opencode-config';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';

import { DraftStore } from '../configuration-editor/draft.store';
import { ListsStore } from '../configuration-editor/lists.store';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Ordered rules about what an assistant may do. */
@Component({
  selector: 'opencode-access-rules',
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
    SettingsRowComponent,
  ],
  templateUrl: './access-rules.component.html',
})
export class AccessRulesComponent {
  readonly path = input.required<string>();
  /** What a new rule says. */
  readonly template = input.required<JsonObject>();
  readonly effects = input.required<readonly string[]>();
  /** Actions to choose from. Without them the action is free text. */
  readonly actions = input<readonly string[]>([]);
  /** Where a rule shows the lock of the whole list. */
  readonly rowPointer = input<string | null>(null);
  readonly label = input.required<string>();
  readonly addLabel = input.required<string>();
  readonly emptyText = input.required<string>();
  protected readonly draft = inject(DraftStore);
  protected readonly lists = inject(ListsStore);
  protected readonly rules = computed(() => this.lists.ruleEntries(this.path()));
  protected readonly locked = computed(() => this.draft.isPathMutationLocked(this.path()));

  protected add(): void {
    this.lists.addRule(this.path(), this.template());
  }
}
