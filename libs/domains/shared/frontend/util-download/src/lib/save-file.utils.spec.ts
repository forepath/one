import { saveFile, saveTextFile } from './save-file.utils';

describe('saving files', () => {
  let link: HTMLAnchorElement;
  const createObjectURL = jest.fn((_content: Blob) => 'blob:file');
  const revokeObjectURL = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    link = document.createElement('a');
    jest.spyOn(link, 'click').mockImplementation();
    jest.spyOn(document, 'createElement').mockReturnValue(link);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('saves the file under its name and frees the memory afterwards', () => {
    const content = new Blob(['a']);

    saveFile(content, 'invoice.pdf');

    expect(createObjectURL).toHaveBeenCalledWith(content);
    expect([link.href, link.download]).toEqual(['blob:file', 'invoice.pdf']);
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    jest.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:file');
  });

  it('saves a text', () => {
    saveTextFile('codes', 'codes.txt');

    expect(createObjectURL.mock.calls[0][0].type).toBe('text/plain;charset=utf-8');
    expect(link.download).toBe('codes.txt');
  });
});
