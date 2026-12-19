/** Lifecycle of a document. */
export enum DocumentStatus {
  /** Being written; can be changed and deleted. */
  DRAFT = 'draft',
  /** Frozen and sent; signers of the current tier are invited. */
  IN_PROGRESS = 'in_progress',
  /** Every required signature is there; the final PDF is being produced (retried by a job on failure). */
  COMPLETING = 'completing',
  /** Final PDF with protocol pages archived and sealed. */
  COMPLETED = 'completed',
  /** A signer declined (terminal). */
  DECLINED = 'declined',
  /** The sender voided it (terminal). */
  VOIDED = 'voided',
  /** Not completed before its expiry (terminal). */
  EXPIRED = 'expired',
}

export const DOCUMENT_TERMINAL_STATUSES: readonly DocumentStatus[] = [
  DocumentStatus.COMPLETED,
  DocumentStatus.DECLINED,
  DocumentStatus.VOIDED,
  DocumentStatus.EXPIRED,
];

/** Where a document's content comes from. */
export enum DocumentSource {
  EDITOR = 'editor',
  UPLOAD = 'upload',
  MIXED = 'mixed',
}

/** Kind of a party. */
export enum DocumentPartyKind {
  /** Admin or manager account (signs in admin mode). */
  EMPLOYEE = 'employee',
  /** Customer account (signs in the customer console). */
  CUSTOMER = 'customer',
  /** Anyone else: signs through an emailed link and code. */
  EXTERNAL = 'external',
}

/** What a party does. */
export enum DocumentPartyAction {
  SIGN = 'sign',
  /** Copy recipient: receives the final document only. */
  CC = 'cc',
}

export enum DocumentPartyStatus {
  /** Waiting for an earlier signing tier. */
  PENDING = 'pending',
  INVITED = 'invited',
  VIEWED = 'viewed',
  SIGNED = 'signed',
  DECLINED = 'declined',
  /** Replaced by another party before signing. */
  REPLACED = 'replaced',
}

/** How a party signed. */
export enum DocumentSignatureMethod {
  ELECTRONIC = 'electronic',
  /** Signed on paper; the scan was uploaded (by the signer or an employee). */
  PAPER = 'paper',
}

/** How a signer confirmed the use of their key. */
export enum DocumentSignerAuthMethod {
  /** Password plus second factor (identity step-up). */
  STEP_UP = 'step_up',
  /** One-time code sent to the signer's email address. */
  EMAIL_CODE = 'email_code',
  /** Paper signature uploaded by an employee on the signer's behalf (no signer confirmation). */
  EMPLOYEE_UPLOAD = 'employee_upload',
}

/** Field types that can be placed on documents. */
export enum DocumentFieldType {
  SIGNATURE = 'signature',
  INITIALS = 'initials',
  DATE = 'date',
  LOCATION = 'location',
  NAME = 'name',
  TEXT = 'text',
  CHECKBOX = 'checkbox',
}

export const DOCUMENT_FIELD_TYPES: readonly DocumentFieldType[] = Object.values(DocumentFieldType);

/** Block types of a document / template definition. */
export enum DocumentBlockType {
  TEXT = 'text',
  BUILDING_BLOCK = 'building_block',
  PAGE_BREAK = 'page_break',
  /** Signature row: one signature field (with stamp) per listed role. */
  SIGNATURE = 'signature',
  /** Pages of an uploaded PDF with drawn fields. */
  PDF = 'pdf',
  /** Contract parties: name, company and address of each party (from a signing role, the issuer, or typed). */
  CONTRACT_PARTIES = 'contract_parties',
}

/** Events of the document log (feeds the protocol pages). */
export enum DocumentEventType {
  CREATED = 'created',
  UPDATED = 'updated',
  SENT = 'sent',
  INVITED = 'invited',
  REMINDED = 'reminded',
  VIEWED = 'viewed',
  CODE_SENT = 'code_sent',
  CODE_VERIFIED = 'code_verified',
  CODE_FAILED = 'code_failed',
  SIGNED = 'signed',
  PAPER_UPLOADED = 'paper_uploaded',
  DECLINED = 'declined',
  PARTY_REPLACED = 'party_replaced',
  VOIDED = 'voided',
  EXPIRED = 'expired',
  COMPLETED = 'completed',
  DELIVERED = 'delivered',
}

/** Business objects a document can be linked to. */
export enum DocumentLinkType {
  CUSTOMER_PROFILE = 'customer_profile',
  SUPPLIER_PROFILE = 'supplier_profile',
  EMPLOYEE_PROFILE = 'employee_profile',
  OFFER = 'offer',
  SUBSCRIPTION = 'subscription',
  ARTICLE_ORDER = 'article_order',
  SHIPMENT = 'shipment',
  INVOICE = 'invoice',
  PROJECT = 'project',
  PROJECT_TICKET = 'project_ticket',
  SUPPLIER_CONTRACT = 'supplier_contract',
  CUSTOMER_REFERENCE = 'customer_reference',
  VEHICLE = 'vehicle',
  INVENTORY_LENDING = 'inventory_lending',
}

export const DOCUMENT_LINK_TYPES: readonly DocumentLinkType[] = Object.values(DocumentLinkType);

/** Number prefixes (own counters per tenant). */
export const DOCUMENT_NUMBER_PREFIX = 'DOC';
export const DOCUMENT_TEMPLATE_NUMBER_PREFIX = 'TPL';
export const DOCUMENT_BUILDING_BLOCK_NUMBER_PREFIX = 'BLK';

/** Limits. */
export const DOCUMENT_MAX_BLOCKS = 200;
export const DOCUMENT_MAX_PARTIES = 20;
export const DOCUMENT_MAX_LINKS = 50;
export const DOCUMENT_MAX_FIELDS = 300;
export const DOCUMENT_TEXT_BLOCK_MAX_LENGTH = 50_000;
export const DOCUMENT_TITLE_MAX_LENGTH = 200;
export const DOCUMENT_UPLOAD_MAX_BYTES = 15 * 1024 * 1024;
/** Signature images (drawn / typed / uploaded / cropped from a scan): PNG only. */
export const DOCUMENT_SIGNATURE_IMAGE_MAX_BYTES = 512 * 1024;
export const DOCUMENT_SIGNATURE_IMAGE_MAX_PIXELS = 2000;

/** Defaults (settings: DOCUMENT_DEFAULT_EXPIRY_DAYS, DOCUMENT_REMINDER_FIRST_DAYS, DOCUMENT_REMINDER_INTERVAL_DAYS). */
export const DEFAULT_DOCUMENT_EXPIRY_DAYS = 30;
export const DEFAULT_DOCUMENT_REMINDER_FIRST_DAYS = 3;
export const DEFAULT_DOCUMENT_REMINDER_INTERVAL_DAYS = 5;

/** Signing link / code lifetimes (settings DOCUMENT_SIGNING_CODE_TTL_MINUTES). */
export const DOCUMENT_SIGNING_CODE_TTL_MINUTES = 15;
export const DOCUMENT_SIGNING_MAX_CODE_ATTEMPTS = 5;
export const DOCUMENT_CONFIRMATION_TOKEN_TTL_MINUTES = 30;

/** Role keys and field ids. */
export const DOCUMENT_ROLE_KEY_PATTERN = /^[a-z][a-z0-9_]{0,31}$/;
export const DOCUMENT_FIELD_ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
