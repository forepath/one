import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  DOCUMENT_ROLE_KEY_PATTERN,
  type DocumentLanguage,
  type DocumentLocalizedRole,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcFormControlComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';

import { documentRoleColor, documentRoleKey, roleLabel } from '../document-editor.model';

let nextRolesEditorId = 0;

/**
 * Signing roles of a document / template (or role placeholders of a building block): label in the active language
 * and a stable key the fields refer to.
 */
@Component({
  selector: 'framework-document-roles-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, FpcFormControlComponent, FpcListEditorComponent, FpcListEditorItemDirective],
  templateUrl: './document-roles-editor.component.html',
  styleUrl: './document-roles-editor.component.scss',
})
export class DocumentRolesEditorComponent {
  readonly roles = input<readonly DocumentLocalizedRole[]>([]);
  readonly language = input.required<DocumentLanguage>();
  readonly languages = input<readonly DocumentLanguage[]>([]);
  readonly disabled = input(false);
  readonly label = input($localize`:@@featureDocumentsEditor-roles:Roles`);
  readonly rolesChange = output<DocumentLocalizedRole[]>();

  readonly idPrefix = `docRoles${nextRolesEditorId++}`;
  readonly addLabel = $localize`:@@featureDocumentsEditor-addRole:Add role`;
  readonly emptyText = $localize`:@@featureDocumentsEditor-noRoles:No roles yet.`;
  readonly labelLabel = $localize`:@@featureDocumentsEditor-roleLabel:Label`;
  readonly keyLabel = $localize`:@@featureDocumentsEditor-roleKey:Key`;
  readonly itemLabel = (role: DocumentLocalizedRole) => roleLabel(role, this.language());

  colorOf(key: string): string {
    return documentRoleColor(key, this.roles());
  }

  keyInvalid(role: DocumentLocalizedRole, index: number): boolean {
    return (
      !DOCUMENT_ROLE_KEY_PATTERN.test(role.key) ||
      this.roles().some((other, i) => i !== index && other.key === role.key)
    );
  }

  add(): void {
    const roles = this.roles();
    const key = documentRoleKey(
      `role_${roles.length + 1}`,
      roles.map((role) => role.key),
    );
    const languages = this.languages().length ? this.languages() : [this.language()];
    const label = Object.fromEntries(languages.map((language) => [language, '']));

    this.rolesChange.emit([...roles, { key, label }]);
  }

  remove(index: number): void {
    this.rolesChange.emit(this.roles().filter((_, i) => i !== index));
  }

  setLabel(index: number, value: string): void {
    this.rolesChange.emit(
      this.roles().map((role, i) =>
        i === index ? { ...role, label: { ...role.label, [this.language()]: value } } : role,
      ),
    );
  }

  setKey(index: number, value: string): void {
    const key = value.trim().toLowerCase();

    this.rolesChange.emit(this.roles().map((role, i) => (i === index ? { ...role, key } : role)));
  }
}
