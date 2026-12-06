import { firstValueFrom, take, toArray } from 'rxjs';

import {
  AppSessionStore,
  getDesktopSessionBridge,
  isCrossSiteApi,
  SESSION_BROADCAST_CHANNEL_NAME,
  SESSION_CSRF_STORAGE_KEY,
  SESSION_REFRESH_LOCK_NAME,
  SESSION_REFRESH_TOKEN_STORAGE_KEY,
  type DesktopSessionBridge,
} from './app-session';
import { LEGACY_PENDING_LOGIN_PASSWORD_STORAGE_KEY, USERS_JWT_STORAGE_KEY } from './auth-storage';

type FetchMock = jest.Mock<Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>>;

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

function storedValues(storage: Storage): (string | null)[] {
  return Array.from({ length: storage.length }, (_, index) => storage.getItem(storage.key(index) ?? ''));
}

/** Minimal in-process BroadcastChannel: every instance with the same name receives the others' messages. */
class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;

  constructor(readonly name: string) {
    FakeBroadcastChannel.instances.push(this);
  }

  postMessage(data: unknown): void {
    for (const other of FakeBroadcastChannel.instances) {
      if (other !== this && other.name === this.name) {
        other.onmessage?.({ data });
      }
    }
  }

  close(): void {
    FakeBroadcastChannel.instances = FakeBroadcastChannel.instances.filter((instance) => instance !== this);
  }
}

describe('AppSessionStore', () => {
  const apiUrl = 'http://localhost:3100/api/';
  let store: AppSessionStore;
  let fetchMock: FetchMock;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    fetchMock = jest.fn();
    (globalThis as { fetch?: unknown }).fetch = fetchMock;
    store = new AppSessionStore();
  });

  afterEach(() => {
    store.resetForTests();
    (globalThis as { fetch?: unknown }).fetch = originalFetch;
    delete (globalThis as { forepathDesktopSession?: unknown }).forepathDesktopSession;
    delete (navigator as { locks?: unknown }).locks;
    jest.restoreAllMocks();
  });

  it('removes credentials earlier versions kept in web storage', () => {
    localStorage.setItem(USERS_JWT_STORAGE_KEY, 'old-jwt');
    sessionStorage.setItem(LEGACY_PENDING_LOGIN_PASSWORD_STORAGE_KEY, 'secret');

    store.configure({ apiUrl });

    expect(localStorage.getItem(USERS_JWT_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(LEGACY_PENDING_LOGIN_PASSWORD_STORAGE_KEY)).toBeNull();
  });

  it('returns null without any request when nothing hints at a session', async () => {
    store.configure({ apiUrl });

    await expect(store.getAccessToken()).resolves.toBeNull();
    await expect(store.getAccessToken()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the access token in memory only and the CSRF token in localStorage', async () => {
    store.configure({ apiUrl });

    expect(store.establish({ access_token: 'access', expires_in: 900, csrf_token: 'csrf' })).toBe(true);
    await expect(store.getAccessToken()).resolves.toBe('access');
    expect(localStorage.getItem(SESSION_CSRF_STORAGE_KEY)).toBe('csrf');
    expect(storedValues(localStorage)).not.toContain('access');
    expect(storedValues(sessionStorage)).not.toContain('access');
    expect(store.establish({})).toBe(false);
  });

  it('refreshes a token close to expiry once for concurrent callers (cookie transport + CSRF)', async () => {
    store.configure({ apiUrl, tenantId: 'acme' });
    store.establish({ access_token: 'old', expires_in: 10, csrf_token: 'csrf-1' });
    fetchMock.mockResolvedValue(jsonResponse(200, { access_token: 'new', expires_in: 900, csrf_token: 'csrf-2' }));

    const [first, second] = await Promise.all([store.getAccessToken(), store.getAccessToken()]);

    expect(first).toBe('new');
    expect(second).toBe('new');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3100/api/auth/refresh', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Tenant': 'acme',
        'X-CSRF-Token': 'csrf-1',
      },
      body: '{}',
      credentials: 'include',
    });
    expect(localStorage.getItem(SESSION_CSRF_STORAGE_KEY)).toBe('csrf-2');
    await expect(store.getAccessToken()).resolves.toBe('new');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('attempts a single bootstrap refresh when a CSRF token hints at a session', async () => {
    localStorage.setItem(SESSION_CSRF_STORAGE_KEY, 'csrf');
    store.configure({ apiUrl });
    fetchMock.mockResolvedValue(jsonResponse(200, { access_token: 'restored', expires_in: 900 }));

    await expect(store.getAccessToken()).resolves.toBe('restored');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ends the session when the refresh token is rejected and does not retry', async () => {
    localStorage.setItem(SESSION_CSRF_STORAGE_KEY, 'csrf');
    store.configure({ apiUrl });
    fetchMock.mockResolvedValue(jsonResponse(401, { code: 'SESSION_REFRESH_INVALID' }));

    await expect(store.getAccessToken()).resolves.toBeNull();
    await expect(store.getAccessToken()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(SESSION_CSRF_STORAGE_KEY)).toBeNull();
  });

  it('emits ended$ when an active session cannot be refreshed any more', async () => {
    store.configure({ apiUrl });
    store.establish({ access_token: 'old', expires_in: 10, csrf_token: 'csrf' });
    fetchMock.mockResolvedValue(jsonResponse(403, { code: 'CSRF_INVALID' }));

    const ended = firstValueFrom(store.ended$);

    await expect(store.getAccessToken()).resolves.toBeNull();
    await expect(ended).resolves.toBeUndefined();
  });

  it('does not repeat a failed bootstrap attempt but keeps an active session after network errors', async () => {
    localStorage.setItem(SESSION_CSRF_STORAGE_KEY, 'csrf');
    store.configure({ apiUrl });
    fetchMock.mockRejectedValue(new TypeError('network'));

    await expect(store.getAccessToken()).resolves.toBeNull();
    await expect(store.getAccessToken()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    store.establish({ access_token: 'old', expires_in: 10, csrf_token: 'csrf' });

    await expect(store.getAccessToken()).resolves.toBeNull();
    fetchMock.mockResolvedValue(jsonResponse(200, { access_token: 'new', expires_in: 900 }));
    await expect(store.getAccessToken()).resolves.toBe('new');
    expect(localStorage.getItem(SESSION_CSRF_STORAGE_KEY)).toBe('csrf');
  });

  it('uses the body transport and the desktop bridge when the console runs in a desktop app', async () => {
    const bridge: DesktopSessionBridge = {
      getRefreshToken: jest.fn().mockResolvedValue('refresh-1'),
      setRefreshToken: jest.fn().mockResolvedValue(undefined),
    };

    (globalThis as { forepathDesktopSession?: unknown }).forepathDesktopSession = bridge;
    store.configure({ apiUrl });
    fetchMock.mockResolvedValue(
      jsonResponse(200, { access_token: 'desktop', expires_in: 900, refresh_token: 'refresh-2' }),
    );

    expect(store.sessionRequestOptions()).toEqual({
      withCredentials: false,
      headers: { 'X-Session-Transport': 'body' },
    });
    await expect(store.getAccessToken()).resolves.toBe('desktop');
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3100/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Session-Transport': 'body' },
      body: JSON.stringify({ refresh_token: 'refresh-1' }),
      credentials: 'omit',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(bridge.setRefreshToken).toHaveBeenCalledWith('refresh-2');

    store.end();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(bridge.setRefreshToken).toHaveBeenLastCalledWith(null);
  });

  describe('cross-site API (sessionStorage fallback)', () => {
    const crossSiteApi = 'https://api.example.com/api/';

    it('detects cross-site APIs by scheme and registrable domain', () => {
      expect(isCrossSiteApi('http://localhost:3100/api', 'http://localhost:4100')).toBe(false);
      expect(isCrossSiteApi('/api', 'https://console.example.com')).toBe(false);
      expect(isCrossSiteApi('https://api.example.com/api', 'https://console.example.com')).toBe(false);
      expect(isCrossSiteApi('https://api.example.co.uk/api', 'https://app.example.co.uk')).toBe(false);
      expect(isCrossSiteApi('http://host.docker.internal:3100/api', 'http://localhost:4100')).toBe(true);
      expect(isCrossSiteApi('https://api.other.co.uk/api', 'https://app.example.co.uk')).toBe(true);
      expect(isCrossSiteApi('https://company-api.io/api', 'https://console.company.com')).toBe(true);
      expect(isCrossSiteApi('http://api.example.com/api', 'https://console.example.com')).toBe(true);
    });

    it('keeps the refresh token in sessionStorage and refreshes with the body transport', async () => {
      store.configure({ apiUrl: crossSiteApi });

      expect(store.sessionRequestOptions({ includeCsrf: true })).toEqual({
        withCredentials: false,
        headers: { 'X-Session-Transport': 'body' },
      });
      store.establish({ access_token: 'old', expires_in: 10, refresh_token: 'refresh-1' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(sessionStorage.getItem(SESSION_REFRESH_TOKEN_STORAGE_KEY)).toBe('refresh-1');
      expect(storedValues(localStorage)).not.toContain('refresh-1');

      fetchMock.mockResolvedValue(
        jsonResponse(200, { access_token: 'new', expires_in: 900, refresh_token: 'refresh-2' }),
      );
      await expect(store.getAccessToken()).resolves.toBe('new');
      expect(fetchMock).toHaveBeenCalledWith('https://api.example.com/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Session-Transport': 'body' },
        body: JSON.stringify({ refresh_token: 'refresh-1' }),
        credentials: 'omit',
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(sessionStorage.getItem(SESSION_REFRESH_TOKEN_STORAGE_KEY)).toBe('refresh-2');

      store.end();
      expect(sessionStorage.getItem(SESSION_REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
    });

    it('restores the session after a reload from the refresh token of this tab', async () => {
      sessionStorage.setItem(SESSION_REFRESH_TOKEN_STORAGE_KEY, 'refresh-1');
      store.configure({ apiUrl: crossSiteApi });
      fetchMock.mockResolvedValue(
        jsonResponse(200, { access_token: 'restored', expires_in: 900, refresh_token: 'r2' }),
      );

      await expect(store.getAccessToken()).resolves.toBe('restored');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it('ignores an incomplete desktop bridge', () => {
    (globalThis as { forepathDesktopSession?: unknown }).forepathDesktopSession = { getRefreshToken: () => null };

    expect(getDesktopSessionBridge()).toBeNull();
  });

  it('builds credentialed session request options with the CSRF token in browsers', () => {
    localStorage.setItem(SESSION_CSRF_STORAGE_KEY, 'csrf');

    expect(store.sessionRequestOptions()).toEqual({ withCredentials: true, headers: {} });
    expect(store.sessionRequestOptions({ includeCsrf: true })).toEqual({
      withCredentials: true,
      headers: { 'X-CSRF-Token': 'csrf' },
    });
  });

  describe('refreshAfterRejection', () => {
    it('reuses a newer token without a request', async () => {
      store.configure({ apiUrl });
      store.establish({ access_token: 'current', expires_in: 900, csrf_token: 'csrf' });

      await expect(store.refreshAfterRejection('older')).resolves.toBe('current');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('refreshes when the current token itself was rejected', async () => {
      store.configure({ apiUrl });
      store.establish({ access_token: 'current', expires_in: 900, csrf_token: 'csrf' });
      fetchMock.mockResolvedValue(jsonResponse(200, { access_token: 'replacement', expires_in: 900 }));

      await expect(store.refreshAfterRejection('current')).resolves.toBe('replacement');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does nothing for requests that carried no token', async () => {
      store.configure({ apiUrl });

      await expect(store.refreshAfterRejection(null)).resolves.toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('serializes refreshes across tabs with a Web Lock', async () => {
    const request = jest.fn((_name: string, callback: () => Promise<unknown>) => callback());

    (navigator as { locks?: unknown }).locks = { request };
    store.configure({ apiUrl });
    store.establish({ access_token: 'old', expires_in: 10, csrf_token: 'csrf' });
    fetchMock.mockResolvedValue(jsonResponse(200, { access_token: 'new', expires_in: 900 }));

    await expect(store.getAccessToken()).resolves.toBe('new');
    expect(request).toHaveBeenCalledWith(SESSION_REFRESH_LOCK_NAME, expect.any(Function));
  });

  describe('across tabs', () => {
    const originalChannel = (globalThis as { BroadcastChannel?: unknown }).BroadcastChannel;
    let otherTab: AppSessionStore;

    beforeEach(() => {
      FakeBroadcastChannel.instances = [];
      (globalThis as { BroadcastChannel?: unknown }).BroadcastChannel = FakeBroadcastChannel;
      store = new AppSessionStore();
      otherTab = new AppSessionStore();
      store.configure({ apiUrl });
      otherTab.configure({ apiUrl });
    });

    afterEach(() => {
      otherTab.resetForTests();
      (globalThis as { BroadcastChannel?: unknown }).BroadcastChannel = originalChannel;
    });

    it('hands a rotated cross-site refresh token over to a duplicated tab that still holds the old one', () => {
      const sender = new FakeBroadcastChannel(SESSION_BROADCAST_CHANNEL_NAME);

      sessionStorage.setItem(SESSION_REFRESH_TOKEN_STORAGE_KEY, 'r1');
      sender.postMessage({ type: 'refresh-rotated', previous: 'r1', next: 'r2' });
      expect(sessionStorage.getItem(SESSION_REFRESH_TOKEN_STORAGE_KEY)).toBe('r2');

      sender.postMessage({ type: 'refresh-rotated', previous: 'other', next: 'r3' });
      expect(sessionStorage.getItem(SESSION_REFRESH_TOKEN_STORAGE_KEY)).toBe('r2');
      sender.close();
    });

    it('shares new access tokens so other tabs do not refresh', async () => {
      expect(FakeBroadcastChannel.instances.every((channel) => channel.name === SESSION_BROADCAST_CHANNEL_NAME)).toBe(
        true,
      );

      store.establish({ access_token: 'shared', expires_in: 900, csrf_token: 'csrf' });

      await expect(otherTab.getAccessToken()).resolves.toBe('shared');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('re-checks for a token another tab refreshed while waiting for the lock', async () => {
      const request = jest.fn((_name: string, callback: () => Promise<unknown>) => {
        // The other tab finished its refresh while this one waited.
        otherTab.establish({ access_token: 'from-other-tab', expires_in: 900 });

        return callback();
      });

      (navigator as { locks?: unknown }).locks = { request };
      store.establish({ access_token: 'old', expires_in: 10, csrf_token: 'csrf' });

      await expect(store.getAccessToken()).resolves.toBe('from-other-tab');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('ends the session in other tabs on logout', async () => {
      store.establish({ access_token: 'shared', expires_in: 900, csrf_token: 'csrf' });

      const ended = firstValueFrom(otherTab.ended$.pipe(take(1), toArray()));

      store.end();

      await expect(ended).resolves.toHaveLength(1);
      await expect(otherTab.getAccessToken()).resolves.toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
