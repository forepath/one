import { Component, ElementRef, inject, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { ENVIRONMENT, LocaleService } from '@forepath/decabill/frontend/util-configuration';
import { NOTIFICATION_PREFERENCES } from '@forepath/decabill/frontend/util-contributor-host';
import { IdentityLegalBarComponent, IdentityLogoutConfirmModalComponent } from '@forepath/identity/frontend';
import {
  ActionCenterPanelComponent,
  ActionCenterToggleComponent,
} from '@forepath/shared/frontend/feature-action-center';
import {
  NotificationCenterPanelComponent,
  NotificationCenterToggleComponent,
  NotificationToastHostComponent,
} from '@forepath/shared/frontend/feature-notification-center';
import { StandaloneLoadingService } from '@forepath/shared/frontend/util-loading-indicator';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import { BehaviorSubject } from 'rxjs';

import { createFrameTest } from '../../testing/frame.testing';
import { ConsoleSidebarComponent } from '../console-sidebar/console-sidebar.component';

import { ConsoleFrameComponent } from './console-frame.component';

@Component({ template: 'quick search of {{ navigation().length }} in {{ mode() }}' })
class QuickSearchStubComponent {
  readonly navigation = input.required<unknown[]>();
  readonly mode = input.required<string>();
  readonly canAccessAdministration = input(false);
  readonly canAccessAdminOnly = input(false);
}

@Component({ selector: 'stub-cart-toggle', template: 'cart toggle' })
class CartToggleStubComponent {}

@Component({ selector: 'stub-cart-panel', template: 'cart panel' })
class CartPanelStubComponent {}

@Component({ selector: 'stub-areas', template: 'areas' })
class AreasStubComponent {}

@Component({ selector: 'stub-preferences', template: 'preferences' })
class PreferencesStubComponent {}

@Component({ selector: 'framework-console-sidebar', template: 'sidebar' })
class SidebarStubComponent {
  readonly customerAreas = input<unknown>();
  readonly width = signal('15rem');
}

@Component({ selector: 'identity-logout-confirm-modal', template: '' })
class LogoutStubComponent {
  readonly open = jest.fn();
}

/** All parts of the frame that only have to be there. Each shows its own name. */
@Component({
  selector: `identity-legal-bar, shared-action-center-panel, shared-action-center-toggle,
    shared-notification-center-panel, shared-notification-center-toggle, shared-notification-toast-host`,
  template: '{{ name }} <ng-content />',
})
class PartStubComponent {
  protected readonly name = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.localName;
}

describe('ConsoleFrameComponent', () => {
  const create = (params: Record<string, string> = {}) => {
    const test = createFrameTest();
    const queryParams = new BehaviorSubject(params);
    const loading = { isLoading: signal(false), setLoading: jest.fn() };
    const frameParts = {
      quickSearch: QuickSearchStubComponent,
      cartToggle: CartToggleStubComponent,
      cartPanel: CartPanelStubComponent,
      customerAreas: AreasStubComponent,
    };

    TestBed.overrideComponent(ConsoleFrameComponent, {
      remove: {
        imports: [
          ActionCenterPanelComponent,
          ActionCenterToggleComponent,
          ConsoleSidebarComponent,
          IdentityLegalBarComponent,
          IdentityLogoutConfirmModalComponent,
          NotificationCenterPanelComponent,
          NotificationCenterToggleComponent,
          NotificationToastHostComponent,
        ],
      },
      add: {
        imports: [LogoutStubComponent, SidebarStubComponent, PartStubComponent],
      },
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: NOTIFICATION_PREFERENCES, useValue: PreferencesStubComponent },
        { provide: ActivatedRoute, useValue: { queryParams, snapshot: { data: { frameParts } } } },
        { provide: ENVIRONMENT, useValue: { application: { productName: 'Decabill' } } },
        { provide: LocaleService, useValue: { getAvailableLocales: () => [], getCurrentLocale: () => 'en' } },
        { provide: ThemeService, useValue: { isDarkMode: () => false, toggleTheme: jest.fn() } },
        { provide: StandaloneLoadingService, useValue: loading },
      ],
    });
    const fixture = TestBed.createComponent(ConsoleFrameComponent);
    const text = () => {
      fixture.detectChanges();

      return fixture.nativeElement.textContent as string;
    };

    return { ...test, fixture, loading, text };
  };

  it('shows customers the search, the cart and their number', () => {
    const { text } = create();

    expect(text()).toContain('quick search of 6 in user');
    expect(text()).toContain('cart toggle');
    expect(text()).toContain('K-1');
    expect(text()).toContain('sidebar');
    expect(text()).not.toContain('shared-action-center-toggle');
  });

  it('shows the administration its tasks and the number of the employee, but no cart', () => {
    const { text, mayAdministrate$, areTasksOpen$, openPage } = create();

    mayAdministrate$.next(true);
    areTasksOpen$.next(true);
    openPage('/administration/overview');
    expect(text()).toContain('shared-action-center-toggle');
    expect(text()).toContain('shared-action-center-panel');
    expect(text()).toContain('E-1');
    expect(text()).not.toContain('cart toggle');
  });

  it('opens the panels of the cart and of the notifications with their settings', () => {
    const { text, isCartOpen$, areNotificationsOpen$ } = create();

    isCartOpen$.next(true);
    expect(text()).toContain('cart panel');
    isCartOpen$.next(false);
    areNotificationsOpen$.next(true);
    expect(text()).toMatch(/shared-notification-center-panel\s+preferences/);
  });

  it('shows nothing but the file for an address with a single file', () => {
    const { text, loading } = create({ standalone: '1' });

    expect(text()).not.toContain('quick search');
    expect(loading.setLoading).toHaveBeenCalledWith(true);
  });

  it('leaves out the sidebar on pages for signing in', () => {
    const { text, openPage } = create();

    openPage('/login');
    expect(text()).not.toContain('sidebar');
    expect(text()).not.toContain('identity-legal-bar');
  });
});
