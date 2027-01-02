import { createTestFile } from '../../testing/file-explorer.testing';

import { INITIAL_FILE_EXPLORER_STATE } from './file-explorer.reducer';
import {
  selectFileExplorerError,
  selectFileExplorerVerifyResult,
  selectFileTreeNodes,
} from './file-explorer.selectors';

describe('selectors of the file explorer', () => {
  it('reads the state and turns the folders into lines', () => {
    const entry = createTestFile('a.pdf');
    const verifyResult = { verdict: 'unknown' as const };
    const fileExplorer = {
      ...INITIAL_FILE_EXPLORER_STATE,
      viewTenantId: 'acme',
      directoriesByPath: { 'tenant|acme|': [entry] },
      verifyResult,
      error: 'offline',
    };

    expect(selectFileTreeNodes({ fileExplorer })).toEqual([{ entry, depth: 0, isExpanded: false }]);
    expect(selectFileExplorerVerifyResult({ fileExplorer })).toBe(verifyResult);
    expect(selectFileExplorerError({ fileExplorer })).toBe('offline');
  });
});
