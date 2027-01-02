import type { FpcMenuItem } from '@forepath/shared/frontend/ui-components';

/** Entries of the menu of a file or a directory. */
export function layerFileMenuItems(options: { isDirectory: boolean; canPaste: boolean }): FpcMenuItem[] {
  return [
    {
      id: 'new-file',
      icon: 'file-earmark-plus',
      label: $localize`:@@opencode-contextNewFile:New File`,
    },
    {
      id: 'new-directory',
      icon: 'folder-plus',
      label: $localize`:@@opencode-contextNewDirectory:New Directory`,
    },
    ...(options.isDirectory
      ? [
          {
            id: 'refresh',
            icon: 'arrow-clockwise',
            label: $localize`:@@opencode-contextRefresh:Refresh`,
            dividerBefore: true,
          },
        ]
      : []),
    {
      id: 'copy',
      icon: 'clipboard',
      label: $localize`:@@opencode-contextCopy:Copy`,
      dividerBefore: true,
    },
    { id: 'cut', icon: 'scissors', label: $localize`:@@opencode-contextCut:Cut` },
    ...(options.canPaste
      ? [{ id: 'paste', icon: 'clipboard-check', label: $localize`:@@opencode-contextPaste:Paste` }]
      : []),
    {
      id: 'delete',
      icon: 'trash',
      label: $localize`:@@opencode-contextDelete:Delete`,
      danger: true,
      dividerBefore: true,
    },
  ];
}
