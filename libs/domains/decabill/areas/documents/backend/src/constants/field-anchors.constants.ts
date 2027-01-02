/**
 * Host of the internal field anchors: field boxes are rendered as links to this host so the measured link annotations
 * of the PDF give their exact page areas. Content links to this host are never rendered (they could fake a field).
 */
export const DOCUMENT_FIELD_ANCHOR_HOST = 'doc-field.invalid';

export const DOCUMENT_FIELD_ANCHOR_PREFIX = `https://${DOCUMENT_FIELD_ANCHOR_HOST}/`;
