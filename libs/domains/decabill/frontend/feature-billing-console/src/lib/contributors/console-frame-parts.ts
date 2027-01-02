import type { Type } from '@angular/core';
import type { ConsoleFrameParts } from '@forepath/decabill/frontend/util-contributor-host';

/** Loads the components of this library that are inside the frame of the console. */
export async function loadFrameParts(loadQuickSearch: () => Promise<Type<unknown>>): Promise<ConsoleFrameParts> {
  const [quickSearch, toggle, panel, areas] = await Promise.all([
    loadQuickSearch(),
    import('../cart/cart-toggle/cart-toggle.component'),
    import('../cart/cart-panel/cart-panel.component'),
    import('../container/sidebar-areas/sidebar-areas.component'),
  ]);

  return {
    quickSearch,
    cartToggle: toggle.CartToggleComponent,
    cartPanel: panel.CartPanelComponent,
    customerAreas: areas.SidebarAreasComponent,
  };
}
