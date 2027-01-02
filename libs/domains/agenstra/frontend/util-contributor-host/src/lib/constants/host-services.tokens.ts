import { InjectionToken } from '@angular/core';

import type { CodeEditorLoader } from '../types/code-editor.types';

export const CODE_EDITOR = new InjectionToken<CodeEditorLoader>('CONTRIBUTOR_CODE_EDITOR');
