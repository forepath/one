import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { DEFAULT_PDF_RENDERER_ALLOWED_HOSTS } from './html-pdf.constants';

export const HTML_PDF_SETTINGS = defineSettings('html-pdf', {
  allowedHosts: {
    env: 'PDF_RENDERER_ALLOWED_HOSTS',
    type: 'list',
    default: [...DEFAULT_PDF_RENDERER_ALLOWED_HOSTS],
    emptyCounts: true,
    description: 'Hosts that the renderer may fetch from over HTTPS. Empty means no network at all.',
  },
  noSandbox: {
    env: 'PDF_RENDERER_NO_SANDBOX',
    type: 'boolean',
    default: true,
    description: 'Chromium runs without its sandbox, which most containers do not support.',
  },
});
