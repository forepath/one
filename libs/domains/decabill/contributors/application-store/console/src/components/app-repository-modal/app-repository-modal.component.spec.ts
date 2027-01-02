import { throwError } from 'rxjs';

import { api, render, setup } from '../../testing/application-store-views.testing';
import { repository } from '../../testing/application-store.testing';

import { AppRepositoryModalComponent } from './app-repository-modal.component';

describe('AppRepositoryModalComponent', () => {
  beforeEach(() => setup());

  it('adds a repository', () => {
    const { page } = render(AppRepositoryModalComponent, { open: true });
    const saved = jest.fn();

    page.saved.subscribe(saved);
    expect(page.form).toMatchObject({ ref: 'main', enabled: true, publicListing: false });
    Object.assign(page.form, { name: ' acme ', url: ' https://git.example.com ', publicKeys: 'KEY' });
    page.save();
    expect(api['createRepository']).toHaveBeenCalledWith({
      name: 'acme',
      url: 'https://git.example.com',
      ref: 'main',
      publicKeys: 'KEY',
      enabled: true,
      publicListing: false,
    });
    expect([page.open(), saved.mock.calls.length]).toEqual([false, 1]);
  });

  it('leaves out what the settings decide', () => {
    const { page } = render(AppRepositoryModalComponent, {
      open: true,
      repository: repository({ isDefault: true, keysFromSettings: true }),
    });

    expect(page.form.publicKeys).toBe('');
    page.save();
    expect(api['changeRepository']).toHaveBeenCalledWith('repo-2', {
      enabled: true,
      publicListing: false,
      publicApps: null,
    });
  });

  it('starts a public selection with every application', () => {
    const { page } = render(AppRepositoryModalComponent, { open: true, repository: repository() });

    page.setPublicAll(false);
    expect(page.form.publicApps).toEqual(['wiki', 'agent']);
    page.setPublicAll(true);
    expect(page.form.publicApps).toBeNull();
  });

  it('stays open with the reason', () => {
    api['createRepository'].mockReturnValue(throwError(() => ({ error: { message: ['a', 'b'] } })));
    const { page } = render(AppRepositoryModalComponent, { open: true });

    page.save();
    expect([page.error(), page.open(), page.busy()]).toEqual(['a\nb', true, false]);
  });
});
