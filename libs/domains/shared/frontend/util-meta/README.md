# shared-frontend-util-meta

Page meta tags of the web apps.

## Canonical URLs (`provideCanonicalUrl`)

One router-driven service, `CanonicalUrlService`, owns the URL identity of every page: `<link rel="canonical">`, the hreflang alternates (one per build locale plus `x-default`) and `og:url`. It recomputes them after every navigation from the URL after redirects, without query or fragment, and with the active locale prefix in production builds. Pages never pass URLs themselves; `buildPageMetaTags` / `buildSocialPreviewMetaTags` cover description, robots and the social preview only.

| App                      | Provider                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------ |
| Landing pages            | `provideCanonicalUrl(() => ({ origin: 'https://agenstra.com', localized }))`         |
| Docs                     | `provideDocsCanonicalUrl(environment)` (`feature-docs`; legacy aliases → `/docs`)    |
| Consoles (self-hostable) | `provideConsoleCanonicalUrl(localized)`: browser origin, `noindex, nofollow` default |

Route data: `INDEXABLE_ROUTE_DATA` (`{ robots: 'index, follow' }`) for public console entry points, `{ canonical: false }` to emit nothing. `CanonicalUrlService.suppress()` drops the tags for the current page (e.g. a missing docs page).

The pure URL rules live in `@forepath/shared/frontend/util-meta/canonical`, shared with the sitemap generator (`tools/seo`).

## Running unit tests

Run `nx test shared-frontend-util-meta` to execute the unit tests.

## License

This library is licensed under the **GNU Affero General Public License 3.0 (AGPL-3.0)** with an additional permission: you may combine it with our other parts, and extensions that only use the host API may have their own license. See [LICENSE](./LICENSE).
