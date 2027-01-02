import { DEFAULT_FILE_ICON_CLASS, FILE_EXTENSION_ICON_MAP } from '../constants/file-icon.constants';

/**
 * Bootstrap Icons class for a file name (e.g. `bi-filetype-js`).
 */
export function fileIconClassForName(fileName: string): string {
  const baseName = fileName.split('/').pop() || fileName;
  const ext = baseName.includes('.') ? baseName.split('.').pop()?.toLowerCase() : undefined;

  return FILE_EXTENSION_ICON_MAP[ext || ''] || DEFAULT_FILE_ICON_CLASS;
}

/**
 * Icon name without the `bi-` prefix (for `fpc-dropdown-item` / `fpc-icon`).
 */
export function fileIconNameForName(fileName: string): string {
  return fileIconClassForName(fileName).replace(/^bi-/, '');
}
