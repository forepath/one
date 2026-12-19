import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { DocumentLanguage, TemplateBlock } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';

import { roleLabel } from '../document-editor.model';
import type { DocumentEditorRoleOption } from '../document-text-editor/document-text-editor.component';

import { DocumentBuildingBlockCatalog } from './document-building-block-catalog';

type BuildingBlockRow = Extract<TemplateBlock, { type: 'building_block' }>;

let nextBuildingBlockRowId = 0;

/**
 * A building block used in a document or template: pick a published block and map its role placeholders to the
 * document roles. Locked blocks are used as published; editable ones can be detached into a text block.
 */
@Component({
  selector: 'framework-document-building-block-row',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, FpcBadgeComponent, FpcButtonComponent, FpcFormControlComponent, FpcFormFieldComponent],
  templateUrl: './document-building-block-row.component.html',
})
export class DocumentBuildingBlockRowComponent {
  private readonly catalog = inject(DocumentBuildingBlockCatalog);

  readonly block = input.required<BuildingBlockRow>();
  readonly language = input.required<DocumentLanguage>();
  readonly roles = input<readonly DocumentEditorRoleOption[]>([]);
  readonly disabled = input(false);
  readonly blockChange = output<TemplateBlock>();
  /** Editable blocks only: replace this row by a text block with the given markdown per language. */
  readonly detach = output<void>();

  readonly idPrefix = `docBlockRow${nextBuildingBlockRowId++}`;
  readonly options = this.catalog.published;
  readonly detail = computed(() => this.catalog.details()[this.block().buildingBlockId] ?? null);
  readonly placeholders = computed(() => this.detail()?.publishedContent?.roles ?? []);
  readonly missingLanguage = computed(() => {
    const content = this.detail()?.publishedContent;

    return !!content && !content.languages.includes(this.language());
  });
  readonly title = computed(() => this.detail()?.publishedContent?.title[this.language()] ?? '');

  readonly lockedHint = $localize`:@@featureDocumentsEditor-lockedHint:Used as published; change it in the building blocks.`;
  readonly missingLanguageText = $localize`:@@featureDocumentsEditor-blockMissingLanguage:This building block has no text in this language yet.`;
  readonly detachLabel = $localize`:@@featureDocumentsEditor-detach:Detach into a text block`;

  constructor() {
    this.catalog.loadPublished();
    effect(() => this.catalog.ensureDetail(this.block().buildingBlockId));
  }

  placeholderLabel(key: string): string {
    const role = this.placeholders().find((entry) => entry.key === key);

    return role ? roleLabel(role, this.language()) : key;
  }

  selectBlock(buildingBlockId: string): void {
    this.blockChange.emit({ ...this.block(), buildingBlockId, roleMap: {} });
  }

  mapRole(placeholder: string, role: string): void {
    this.blockChange.emit({ ...this.block(), roleMap: { ...this.block().roleMap, [placeholder]: role } });
  }
}
