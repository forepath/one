# seo

Nx project **`seo`**: build-time SEO artifacts of the public web apps.

- `sitemap.xml` for the landing pages (`agenstra.com`, `decabill.com`, `forepath.io`) and docs sites (`docs.agenstra.com`, `docs.decabill.com`). Each app's `postbuild` runs it after the browser output was copied into `server/browser`:

  ```sh
  npx esbuild tools/seo/src/cli.ts --bundle --platform=node --target=node22 --outfile=tmp/seo/seo.cjs
  node tmp/seo/seo.cjs sitemap --kind=landing --project=apps/agenstra/frontend-landingpage/project.json \
    --origin=https://agenstra.com --dist=dist/apps/agenstra/frontend-landingpage
  ```

  Landing pages list their prerendered routes (`prerendered-routes.json`), docs sites the pages of their generated page locale manifest (`browser/<locale>/assets/docs/pages.json`). Every page appears once per locale it has content in, with hreflang alternates of those locales and `x-default` (a docs page without translation is listed only in the source locale; its translated URL redirects there); URLs come from `@forepath/shared/frontend/util-meta/canonical`, the same rules `CanonicalUrlService` applies to `<link rel="canonical">`.

- A workspace spec that keeps the `NG_SUPPORTED_LOCALES` build define of every localized web app in step with its `i18n` block (`SUPPORTED_LOCALES` reads it for the language switcher and the hreflang alternates).

`robots.txt` is a static file in each app's `public/` folder and points at the sitemap.

Run the specs with `npx jest -c tools/seo/jest.config.ts`.
