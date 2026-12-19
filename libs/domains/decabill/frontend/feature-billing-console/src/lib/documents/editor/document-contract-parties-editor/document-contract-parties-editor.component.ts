import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type {
  ContractPartySource,
  DocumentLanguage,
  TemplateBlock,
  TemplateContractPartyEntry,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';

import { newEditorId, withLocalized } from '../document-editor.model';
import type { DocumentEditorRoleOption } from '../document-text-editor/document-text-editor.component';

type ContractPartiesBlock = Extract<TemplateBlock, { type: 'contract_parties' }>;
type CustomSource = Extract<ContractPartySource, { type: 'custom' }>;

let nextContractPartiesId = 0;

/**
 * Contract parties block: one entry per party with its designation (per language) and where the details come from
 * (the party of a role, the company of this instance, or typed details).
 */
@Component({
  selector: 'framework-document-contract-parties-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  templateUrl: './document-contract-parties-editor.component.html',
})
export class DocumentContractPartiesEditorComponent {
  readonly block = input.required<ContractPartiesBlock>();
  readonly language = input.required<DocumentLanguage>();
  readonly languages = input<readonly DocumentLanguage[]>([]);
  readonly roles = input<readonly DocumentEditorRoleOption[]>([]);
  readonly disabled = input(false);
  readonly blockChange = output<TemplateBlock>();

  readonly idPrefix = `docParties${nextContractPartiesId++}`;
  readonly entries = computed(() => this.block().entries);

  readonly entriesLabel = $localize`:@@featureDocumentsEditor-parties:Parties`;
  readonly addEntryLabel = $localize`:@@featureDocumentsEditor-addParty:Add party`;
  readonly emptyText = $localize`:@@featureDocumentsEditor-noParties:No parties yet.`;
  readonly issuerLabel = $localize`:@@featureDocumentsEditor-sourceIssuer:Our company`;
  readonly customLabel = $localize`:@@featureDocumentsEditor-sourceCustom:Custom details`;
  readonly entryLabel = (entry: TemplateContractPartyEntry, index: number) =>
    entry.label[this.language()]?.trim() || `#${index + 1}`;

  /** Value of the source select (`role:<key>`, `issuer`, `custom`). */
  sourceValue(entry: TemplateContractPartyEntry): string {
    return entry.source.type === 'role' ? `role:${entry.source.role}` : entry.source.type;
  }

  custom(entry: TemplateContractPartyEntry): CustomSource | null {
    return entry.source.type === 'custom' ? entry.source : null;
  }

  setTitle(title: string): void {
    this.blockChange.emit({ ...this.block(), title: withLocalized(this.block().title, this.language(), title) });
  }

  addEntry(): void {
    const label = Object.fromEntries(this.languagesOrActive().map((language) => [language, '']));
    const firstRole = this.roles()[0]?.key;
    const source: ContractPartySource = firstRole ? { type: 'role', role: firstRole } : { type: 'issuer' };

    this.emitEntries([...this.entries(), { id: newEditorId('p'), label, source }]);
  }

  removeEntry(index: number): void {
    this.emitEntries(this.entries().filter((_, i) => i !== index));
  }

  setLabel(index: number, label: string): void {
    this.patchEntry(index, (entry) => ({ ...entry, label: withLocalized(entry.label, this.language(), label) }));
  }

  setSource(index: number, value: string): void {
    const source: ContractPartySource = value.startsWith('role:')
      ? { type: 'role', role: value.slice(5) }
      : value === 'custom'
        ? { type: 'custom', name: '' }
        : { type: 'issuer' };

    this.patchEntry(index, (entry) => ({ ...entry, source }));
  }

  setCustom(index: number, key: keyof Omit<CustomSource, 'type' | 'addressLines'>, value: string): void {
    this.patchEntry(index, (entry) =>
      entry.source.type === 'custom' ? { ...entry, source: { ...entry.source, [key]: value } } : entry,
    );
  }

  setAddress(index: number, value: string): void {
    const addressLines = value.split('\n').map((line) => line.trimEnd());

    this.patchEntry(index, (entry) =>
      entry.source.type === 'custom' ? { ...entry, source: { ...entry.source, addressLines } } : entry,
    );
  }

  addressText(source: CustomSource): string {
    return (source.addressLines ?? []).join('\n');
  }

  private languagesOrActive(): DocumentLanguage[] {
    return this.languages().length ? [...this.languages()] : [this.language()];
  }

  private patchEntry(index: number, patch: (entry: TemplateContractPartyEntry) => TemplateContractPartyEntry): void {
    this.emitEntries(this.entries().map((entry, i) => (i === index ? patch(entry) : entry)));
  }

  private emitEntries(entries: TemplateContractPartyEntry[]): void {
    this.blockChange.emit({ ...this.block(), entries });
  }
}
