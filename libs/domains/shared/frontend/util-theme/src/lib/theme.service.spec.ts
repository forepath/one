import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ThemeService } from './theme.service';

const KEY = 'theme-preference';
const shownTheme = (): string | null => document.documentElement.getAttribute('data-bs-theme');

describe('ThemeService', () => {
  const systemTheme = (dark: boolean): void =>
    void Object.assign(window, { matchMedia: jest.fn(() => ({ matches: dark })) });

  beforeEach(() => {
    localStorage.removeItem(KEY);
    document.documentElement.removeAttribute('data-bs-theme');
    systemTheme(false);
  });

  it('starts with the stored theme, whatever the system uses', () => {
    localStorage.setItem(KEY, 'dark');

    expect(TestBed.inject(ThemeService).isDarkMode()).toBe(true);
    expect(shownTheme()).toBe('dark');
  });

  it('starts with the theme of the system if none is stored', () => {
    systemTheme(true);

    expect(TestBed.inject(ThemeService).isDarkMode()).toBe(true);
  });

  it('shows and stores a change', () => {
    const theme = TestBed.inject(ThemeService);

    theme.toggleTheme();
    TestBed.tick();
    expect([shownTheme(), localStorage.getItem(KEY)]).toEqual(['dark', 'dark']);

    theme.setTheme(false);
    TestBed.tick();
    expect([shownTheme(), localStorage.getItem(KEY)]).toEqual(['light', 'light']);
  });

  it('touches nothing on the server', () => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    localStorage.setItem(KEY, 'dark');

    expect(TestBed.inject(ThemeService).isDarkMode()).toBe(false);
    expect(shownTheme()).toBeNull();
  });
});
