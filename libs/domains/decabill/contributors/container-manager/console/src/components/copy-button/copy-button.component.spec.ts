import { render } from '../../testing/swarm-views.testing';

import { CopyButtonComponent } from './copy-button.component';

describe('CopyButtonComponent', () => {
  const button = (el: HTMLElement) => el.querySelector('button');
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  const useClipboard = (writeText: unknown) =>
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

  it('copies and confirms it for two seconds', async () => {
    const writeText = jest.fn(async () => undefined);

    useClipboard(writeText);

    const { el, fixture } = render(CopyButtonComponent, { value: 'web' });
    const later = jest.spyOn(window, 'setTimeout');

    button(el)?.click();
    await settle();
    fixture.detectChanges();
    expect(writeText).toHaveBeenCalledWith('web');
    expect(el.querySelector('.bi-check2')).not.toBeNull();

    const forget = later.mock.calls.find(([, delay]) => delay === 2000)?.[0];

    (forget as () => void)();
    fixture.detectChanges();
    expect(el.querySelector('.bi-check2')).toBeNull();
    later.mockRestore();
  });

  it('stays quiet when the browser refuses it', async () => {
    useClipboard(jest.fn(async () => Promise.reject(new Error('denied'))));

    const { el, fixture } = render(CopyButtonComponent, { value: 'web' });

    button(el)?.click();
    await settle();
    fixture.detectChanges();
    expect(el.querySelector('.bi-clipboard')).not.toBeNull();
  });
});
