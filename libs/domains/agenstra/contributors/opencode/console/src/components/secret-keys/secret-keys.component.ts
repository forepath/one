import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  inject,
  input,
  model,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListEditorAddDirective,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';

import { valuesEqual } from '../../utils/config-path.utils';
import { SecretsStore } from '../configuration-editor/secrets.store';

/** Names of secrets, with a field for the value of each. */
@Component({
  selector: 'opencode-secret-keys',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcListEditorAddDirective,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  templateUrl: './secret-keys.component.html',
})
export class SecretKeysComponent {
  /** Entry that the secrets belong to. */
  readonly entryKey = input.required<string>();
  readonly names = input.required<readonly string[]>();
  readonly idPrefix = input.required<string>();
  readonly label = input.required<string>();
  readonly emptyText = input.required<string>();
  /** What the field for a new name is called. */
  readonly nameLabel = input.required<string>();
  readonly placeholder = input.required<string>();
  /** Whether names can be added and removed. */
  readonly changeable = input(true, { transform: booleanAttribute });
  /** Whether names can be added, where the others can still be removed. */
  readonly addable = input(true, { transform: booleanAttribute });
  readonly valuesLocked = input(false, { transform: booleanAttribute });
  /** The new name, until it is added. */
  readonly draft = model('');
  readonly added = output<void>();
  readonly removed = output<string>();
  protected readonly secrets = inject(SecretsStore);
  /** The same list as long as the names are the same, so that the fields keep the focus while somebody types. */
  protected readonly keys = computed(() => [...this.names()], { equal: valuesEqual });
  protected readonly showName = (name: string): string => name;

  protected idOf(name: string): string {
    return `${this.idPrefix()}${this.entryKey()}_${name}`;
  }
}
