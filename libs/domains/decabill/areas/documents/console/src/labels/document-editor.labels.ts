import type { DocumentBlockType, DocumentFieldType } from '@decabill/documents-api';

export function documentLanguageLabel(language: string): string {
  switch (language) {
    case 'en':
      return $localize`:@@documents-editor-languageEn:English`;
    case 'de':
      return $localize`:@@documents-editor-languageDe:German`;
    default:
      return language.toUpperCase();
  }
}

export function documentFieldTypeLabel(type: DocumentFieldType): string {
  switch (type) {
    case 'signature':
      return $localize`:@@documents-editor-fieldSignature:Signature`;
    case 'initials':
      return $localize`:@@documents-editor-fieldInitials:Initials`;
    case 'date':
      return $localize`:@@documents-editor-fieldDate:Date`;
    case 'location':
      return $localize`:@@documents-editor-fieldLocation:Location`;
    case 'name':
      return $localize`:@@documents-editor-fieldName:Name`;
    case 'text':
      return $localize`:@@documents-editor-fieldText:Text`;
    case 'checkbox':
      return $localize`:@@documents-editor-fieldCheckbox:Checkbox`;
  }
}

export function documentBlockTypeLabel(type: DocumentBlockType): string {
  switch (type) {
    case 'text':
      return $localize`:@@documents-editor-blockText:Text`;
    case 'building_block':
      return $localize`:@@documents-editor-blockBuildingBlock:Building block`;
    case 'page_break':
      return $localize`:@@documents-editor-blockPageBreak:Page break`;
    case 'signature':
      return $localize`:@@documents-editor-blockSignature:Signature row`;
    case 'contract_parties':
      return $localize`:@@documents-editor-blockContractParties:Contract parties`;
    case 'pdf':
      return $localize`:@@documents-editor-blockPdf:Uploaded PDF`;
  }
}

/** One line on what a block type is for (the "Add block" dialog). */
export function documentBlockTypeDescription(type: DocumentBlockType): string {
  switch (type) {
    case 'text':
      return $localize`:@@documents-editor-blockTextHint:Free text with fields and placeholders for the parties.`;
    case 'building_block':
      return $localize`:@@documents-editor-blockBuildingBlockHint:A published, reusable text from the building blocks.`;
    case 'page_break':
      return $localize`:@@documents-editor-blockPageBreakHint:Starts a new page.`;
    case 'signature':
      return $localize`:@@documents-editor-blockSignatureHint:Signature fields for the chosen signers.`;
    case 'contract_parties':
      return $localize`:@@documents-editor-blockContractPartiesHint:Names and addresses of the contract parties.`;
    case 'pdf':
      return $localize`:@@documents-editor-blockPdfHint:Pages of an uploaded PDF with fields placed on them.`;
  }
}

export function documentBlockTypeIcon(type: DocumentBlockType): string {
  switch (type) {
    case 'text':
      return 'text-paragraph';
    case 'building_block':
      return 'bricks';
    case 'page_break':
      return 'file-break';
    case 'signature':
      return 'pen';
    case 'contract_parties':
      return 'people';
    case 'pdf':
      return 'file-earmark-pdf';
  }
}
