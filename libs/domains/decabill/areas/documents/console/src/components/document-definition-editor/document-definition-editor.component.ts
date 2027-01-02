import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  DOCUMENT_MAX_BLOCKS,
  type DocumentBlockType,
  type DocumentLanguage,
  type DocumentLocalizedRole,
  type TemplateBlock,
  type TemplateDefinition,
} from '@decabill/documents-api';
import {
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcLabelComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcModalComponent,
  FpcModalFooterDirective,
  fpcListMove,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';

import { DOCUMENT_BLOCK_TYPES } from '../../constants/documents.constants';
import {
  documentBlockTypeDescription,
  documentBlockTypeIcon,
  documentBlockTypeLabel,
} from '../../labels/document-editor.labels';
import { DocumentBuildingBlockCatalogFacade } from '../../state/document-building-block-catalog/document-building-block-catalog.facade';
import { type DocumentEditorRoleOption } from '../../types/document-editor.types';
import { newEditorId, newTemplateBlock, roleLabel } from '../../utils/document-editor.utils';
import { mapBuildingBlockFields } from '../../utils/document-tokens.utils';
import { DocumentBuildingBlockRowComponent } from '../document-building-block-row/document-building-block-row.component';
import { DocumentContractPartiesEditorComponent } from '../document-contract-parties-editor/document-contract-parties-editor.component';
import { DocumentPdfBlockEditorComponent } from '../document-pdf-block-editor/document-pdf-block-editor.component';
import { DocumentRolesEditorComponent } from '../document-roles-editor/document-roles-editor.component';
import { DocumentTextEditorComponent } from '../document-text-editor/document-text-editor.component';

let nextDefinitionEditorId = 0;

/**
 * The shared content editor of documents and templates: signing roles and the ordered block list (text, building
 * block, page break, signature row, contract parties, uploaded PDF). Works on the template shape; `language` is the
 * variant being edited (documents have exactly one), the structure is the same in every language.
 */
@Component({
  selector: 'framework-document-definition-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcLabelComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcModalComponent,
    FpcModalFooterDirective,
    DocumentBuildingBlockRowComponent,
    DocumentContractPartiesEditorComponent,
    DocumentPdfBlockEditorComponent,
    DocumentRolesEditorComponent,
    DocumentTextEditorComponent,
  ],
  providers: [DocumentBuildingBlockCatalogFacade],
  templateUrl: './document-definition-editor.component.html',
  styleUrl: './document-definition-editor.component.scss',
})
export class DocumentDefinitionEditorComponent {
  private readonly catalog = inject(DocumentBuildingBlockCatalogFacade);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly definition = input.required<TemplateDefinition>();
  readonly language = input.required<DocumentLanguage>();
  readonly disabled = input(false);
  readonly definitionChange = output<TemplateDefinition>();

  readonly idPrefix = `docDefinition${nextDefinitionEditorId++}`;
  readonly blockTypes = DOCUMENT_BLOCK_TYPES.map((type) => ({
    type,
    label: documentBlockTypeLabel(type),
    description: documentBlockTypeDescription(type),
    icon: documentBlockTypeIcon(type),
  }));
  /** "Add block" dialog: the chosen type and, for building blocks, the published block. */
  readonly addOpen = signal(false);
  readonly addType = signal<DocumentBlockType>('text');
  readonly addBuildingBlockId = signal('');
  readonly buildingBlocks = this.catalog.published;
  readonly catalogLoading = this.catalog.loading;
  readonly addValid = computed(() => this.addType() !== 'building_block' || !!this.addBuildingBlockId());
  readonly maxBlocks = DOCUMENT_MAX_BLOCKS;
  readonly blocks = computed(() => this.definition().blocks);
  readonly roleOptions = computed<DocumentEditorRoleOption[]>(() =>
    this.definition().roles.map((role) => ({ key: role.key, label: roleLabel(role, this.language()) })),
  );
  readonly rolePickerItems = computed<FpcCheckPickerItem[]>(() =>
    this.roleOptions().map((role) => ({ id: role.key, label: role.label })),
  );

  readonly blocksLabel = $localize`:@@documents-editor-blocks:Content`;
  readonly addBlockLabel = $localize`:@@documents-editor-addBlock:Add block`;
  readonly addLabel = $localize`:@@documents-editor-addBlockSubmit:Add`;
  readonly emptyBlocksText = $localize`:@@documents-editor-noBlocks:No content yet.`;
  readonly signatureRolesLabel = $localize`:@@documents-editor-signatureRoles:Signers`;
  readonly textLabel = $localize`:@@documents-editor-textBlockLabel:Text`;
  readonly blockLabel = (block: TemplateBlock, index: number): string =>
    `${index + 1}. ${documentBlockTypeLabel(block.type)}`;

  blockTypeLabel(type: DocumentBlockType): string {
    return documentBlockTypeLabel(type);
  }

  blockTypeIcon(type: DocumentBlockType): string {
    return documentBlockTypeIcon(type);
  }

  setRoles(roles: DocumentLocalizedRole[]): void {
    this.emit({ ...this.definition(), roles });
  }

  openAdd(): void {
    this.addType.set('text');
    this.addBuildingBlockId.set('');
    this.addOpen.set(true);
  }

  selectAddType(type: string): void {
    if ((DOCUMENT_BLOCK_TYPES as readonly string[]).includes(type)) this.addType.set(type as DocumentBlockType);

    if (type === 'building_block') this.catalog.loadPublished();
  }

  /** Appends the chosen block and brings it into view. */
  confirmAdd(): void {
    if (!this.addValid()) return;

    const type = this.addType();
    const block = newTemplateBlock(type, this.definition().languages);

    this.addOpen.set(false);
    this.emit({
      ...this.definition(),
      blocks: [
        ...this.blocks(),
        block.type === 'building_block' ? { ...block, buildingBlockId: this.addBuildingBlockId(), roleMap: {} } : block,
      ],
    });
    this.revealLastBlock();
  }

  removeBlock(index: number): void {
    this.emit({ ...this.definition(), blocks: this.blocks().filter((_, i) => i !== index) });
  }

  moveBlock(move: { from: number; to: number }): void {
    this.emit({ ...this.definition(), blocks: fpcListMove(this.blocks(), move.from, move.to) });
  }

  replaceBlock(index: number, block: TemplateBlock): void {
    this.emit({ ...this.definition(), blocks: this.blocks().map((entry, i) => (i === index ? block : entry)) });
  }

  setMarkdown(index: number, markdown: string): void {
    const block = this.blocks()[index];

    if (block?.type !== 'text') return;

    this.replaceBlock(index, { ...block, markdown: { ...block.markdown, [this.language()]: markdown } });
  }

  setSignatureRoles(index: number, roles: string[]): void {
    const block = this.blocks()[index];

    if (block?.type !== 'signature') return;

    this.replaceBlock(index, { ...block, roles });
  }

  /** Replaces an editable building block by a text block with its published texts (roles mapped). */
  detachBlock(index: number): void {
    const block = this.blocks()[index];

    if (block?.type !== 'building_block') return;

    const content = this.catalog.details()[block.buildingBlockId]?.publishedContent;

    if (!content) return;

    const id = newEditorId('b');
    const markdown = Object.fromEntries(
      this.definition().languages.map((language) => [
        language,
        mapBuildingBlockFields(content.markdown[language] ?? '', block.roleMap, id),
      ]),
    );

    this.replaceBlock(index, { id, type: 'text', markdown });
  }

  textOf(block: TemplateBlock): string {
    return block.type === 'text' ? (block.markdown[this.language()] ?? '') : '';
  }

  signatureRolesOf(block: TemplateBlock): string[] {
    return block.type === 'signature' ? block.roles : [];
  }

  asBuildingBlock(block: TemplateBlock): Extract<TemplateBlock, { type: 'building_block' }> | null {
    return block.type === 'building_block' ? block : null;
  }

  asContractParties(block: TemplateBlock): Extract<TemplateBlock, { type: 'contract_parties' }> | null {
    return block.type === 'contract_parties' ? block : null;
  }

  asPdf(block: TemplateBlock): Extract<TemplateBlock, { type: 'pdf' }> | null {
    return block.type === 'pdf' ? block : null;
  }

  /** Scrolls the newest block into view and focuses its first field (after the parent re-rendered the list). */
  private revealLastBlock(): void {
    setTimeout(() => {
      const blocks = this.host.nativeElement.querySelectorAll<HTMLElement>('[data-testid="doc-block"]');
      const last = blocks.item(blocks.length - 1);

      if (!last) return;

      last.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      last
        .querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select, [contenteditable="true"]')
        ?.focus({ preventScroll: true });
    });
  }

  private emit(definition: TemplateDefinition): void {
    this.definitionChange.emit(definition);
  }
}
