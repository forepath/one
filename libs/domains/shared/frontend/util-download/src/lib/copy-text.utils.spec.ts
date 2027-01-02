import { copyText } from './copy-text.utils';

describe('copyText', () => {
  const setClipboard = (clipboard: unknown): void =>
    void Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });

  afterEach(() => setClipboard(undefined));

  it('copies the text', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);

    setClipboard({ writeText });
    await expect(copyText('key')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('key');
  });

  it('says when it is not possible', async () => {
    setClipboard({ writeText: jest.fn().mockRejectedValue(new Error('denied')) });
    await expect(copyText('key')).resolves.toBe(false);
    setClipboard(undefined);
    await expect(copyText('key')).resolves.toBe(false);
  });
});
