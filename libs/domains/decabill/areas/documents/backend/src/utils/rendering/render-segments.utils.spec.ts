import { DocumentBlockType } from '@decabill/documents-api';

import { splitRenderSegments } from './render-segments.utils';

const SOURCE_FILE_ID = '11111111-1111-4111-8111-111111111111';

describe('splitRenderSegments', () => {
  it('splits around uploaded PDFs and trims page breaks at segment edges', () => {
    const segments = splitRenderSegments([
      { id: 'a', type: DocumentBlockType.PAGE_BREAK },
      { id: 'b', type: DocumentBlockType.TEXT, markdown: 'x' },
      { id: 'c', type: DocumentBlockType.PAGE_BREAK },
      { id: 'pdf', type: DocumentBlockType.PDF, storedFileId: SOURCE_FILE_ID, pageCount: 1, fields: [] },
      { id: 'd', type: DocumentBlockType.PAGE_BREAK },
    ]);

    expect(segments.map((segment) => segment.kind)).toEqual(['html', 'pdf']);
    expect(segments[0].kind === 'html' && segments[0].blocks.map((block) => block.id)).toEqual(['b']);
  });
});
