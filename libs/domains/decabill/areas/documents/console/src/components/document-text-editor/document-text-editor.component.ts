import { ChangeDetectionStrategy, Component, computed, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DOCUMENT_VARIABLES, type DocumentFieldType } from '@decabill/documents-api';
import {
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { DOCUMENT_FIELD_TYPE_VALUES } from '../../constants/document-editor.constants';
import { documentFieldTypeLabel } from '../../labels/document-editor.labels';
import { DocumentEditorRoleOption } from '../../types/document-editor.types';
import { documentRoleColor, newEditorId } from '../../utils/document-editor.utils';
import { fieldToken, variableToken } from '../../utils/document-tokens.utils';
import { MarkdownTokenEditorComponent } from '../markdown-token-editor/markdown-token-editor.component';

let nextTextEditorId = 0;

/**
 * Text of a document block or building block: Milkdown editor plus a small toolbar that inserts field tokens
 * (type, role, required) and variables at the cursor.
 */
@Component({
  selector: 'framework-document-text-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcItemCardComponent,
    MarkdownTokenEditorComponent,
  ],
  templateUrl: './document-text-editor.component.html',
  styleUrl: './document-text-editor.component.scss',
})
export class DocumentTextEditorComponent {
  readonly markdown = input('');
  readonly roles = input<readonly DocumentEditorRoleOption[]>([]);
  readonly disabled = input(false);
  /** Variables (`{{customer.company}}`) can be inserted (building blocks: yes as well). */
  readonly variablesEnabled = input(true);
  readonly ariaLabel = input<string | null>(null);
  readonly markdownChange = output<string>();

  private readonly editor = viewChild(MarkdownTokenEditorComponent);

  readonly idPrefix = `docText${nextTextEditorId++}`;
  readonly fieldType = signal<DocumentFieldType>('signature');
  readonly fieldRole = signal('');
  readonly fieldRequired = signal(true);
  readonly variable = signal<string>(DOCUMENT_VARIABLES[0]);

  readonly fieldTypes = DOCUMENT_FIELD_TYPE_VALUES.map((type) => ({ id: type, label: documentFieldTypeLabel(type) }));
  readonly variables = DOCUMENT_VARIABLES;
  readonly selectedRole = computed(() => {
    const roles = this.roles();

    return roles.find((role) => role.key === this.fieldRole())?.key ?? roles[0]?.key ?? '';
  });
  readonly roleKeys = computed(() => this.roles().map((role) => ({ key: role.key })));

  readonly insertFieldLabel = $localize`:@@documents-editor-insertField:Insert field`;
  readonly insertVariableLabel = $localize`:@@documents-editor-insertVariable:Insert variable`;
  readonly fieldTypeLabel = $localize`:@@documents-editor-fieldType:Field`;
  readonly fieldRoleLabel = $localize`:@@documents-editor-fieldRole:Role`;
  readonly variableLabel = $localize`:@@documents-editor-variable:Variable`;
  readonly noRolesText = $localize`:@@documents-editor-fieldNeedsRole:Add a role first to place fields.`;

  roleColor(role: string): string {
    return documentRoleColor(role, this.roleKeys());
  }

  insertField(): void {
    const role = this.selectedRole();

    if (!role) return;

    this.editor()?.insert(
      fieldToken({ type: this.fieldType(), role, id: newEditorId('f'), required: this.fieldRequired() }),
    );
  }

  insertVariable(): void {
    this.editor()?.insert(variableToken(this.variable()));
  }

  onMarkdownChange(markdown: string): void {
    this.markdownChange.emit(markdown);
  }
}
