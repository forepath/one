import { throwError } from 'rxjs';

import { api, render, settle, setup } from '../../testing/application-store-views.testing';

import { AppStoreIconComponent } from './app-store-icon.component';

describe('AppStoreIconComponent', () => {
  const create = jest.fn(() => 'blob:icon');

  beforeEach(() => {
    setup();
    Object.assign(URL, { createObjectURL: create });
  });

  it('fetches an icon once and shows it as an image', async () => {
    const first = render(AppStoreIconComponent, { repositoryId: 'repo-1', app: 'wiki' });
    const second = render(AppStoreIconComponent, { repositoryId: 'repo-1', app: 'wiki' });

    await settle();
    first.fixture.detectChanges();
    second.fixture.detectChanges();
    expect(api['icon']).toHaveBeenCalledTimes(1);
    expect(first.page.url()).not.toBeNull();
    expect(second.page.url()).not.toBeNull();
  });

  it('shows a glyph without an icon', async () => {
    api['icon'].mockReturnValue(throwError(() => ({ status: 404 })));
    const none = render(AppStoreIconComponent, { repositoryId: 'repo-1', app: 'none', hasIcon: false });
    const failed = render(AppStoreIconComponent, { repositoryId: 'repo-1', app: 'failed' });

    await settle();
    expect(api['icon']).toHaveBeenCalledTimes(1);
    expect([none.page.url(), failed.page.url()]).toEqual([null, null]);
    expect(none.el.querySelector('.bi-box-seam')).not.toBeNull();
  });
});
