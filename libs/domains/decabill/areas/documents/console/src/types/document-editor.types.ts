/** A token in plain text (the editor renders it as a chip). */
export interface EditorTokenRange {
  from: number;
  to: number;
  kind: 'field' | 'variable';
  /** Field role (fields only). */
  role?: string;
  /** Field type (fields only). */
  type?: string;
  /** Variable name (variables only). */
  name?: string;
  required?: boolean;
}

/** A role as offered by the field picker (label already in the editor language). */
export interface DocumentEditorRoleOption {
  key: string;
  label: string;
}
