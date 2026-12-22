import { SharedNotFoundPageComponent } from './not-found-page/not-found-page.component';
import { SHARED_NOT_FOUND_PAGE_DATA_KEY } from './not-found-page.config';
import { createSharedNotFoundRoute } from './not-found.routes';

describe('createSharedNotFoundRoute', () => {
  it('is a catch-all route to the not-found page with the brand and without a canonical URL', () => {
    const route = createSharedNotFoundRoute({ brand: 'agenstra' });

    expect(route.path).toBe('**');
    expect(route.component).toBe(SharedNotFoundPageComponent);
    expect(route.redirectTo).toBeUndefined();
    expect(route.data).toEqual({ canonical: false, [SHARED_NOT_FOUND_PAGE_DATA_KEY]: { brand: 'agenstra' } });
  });
});
