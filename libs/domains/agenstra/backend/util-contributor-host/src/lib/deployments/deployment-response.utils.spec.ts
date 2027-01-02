import { readResponseText } from './deployment-response.utils';

describe('readResponseText', () => {
  it('returns the body, or nothing when it cannot be read', async () => {
    await expect(readResponseText(new Response('text'))).resolves.toBe('text');

    const used = new Response('text');

    await used.text();
    await expect(readResponseText(used)).resolves.toBe('');
  });
});
