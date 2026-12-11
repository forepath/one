# seo

Nx project **`seo`**: build-time SEO artifacts of the public web apps.

- `sitemap.xml` for the landing pages (`agenstra.com`, `decabill.com`, `forepath.io`) and docs sites (`docs.agenstra.com`, `docs.decabill.com`). Each app's `postbuild` runs it after the browser output was copied into `server/browser`:

  ```sh
  npx esbuild tools/seo/src/cli.ts --bundle --platform=node --target=node22 --outfile=tmp/seo/seo.cjs
  node tmp/seo/seo.cjs sitemap --kind=landing --project=apps/agenstra/frontend-landingpage/project.json \
    --origin=https://agenstra.com --dist=dist/apps/agenstra/frontend-landingpage
  ```

  Landing pages list their prerendered routes (`prerendered-routes.json`), docs sites the pages of their generated search index (`browser/<locale>/assets/docs/index.json`). Every page appears once per locale with hreflang alternates and `x-default`; URLs come from `@forepath/shared/frontend/util-meta/canonical`, the same rules `CanonicalUrlService` applies to `<link rel="canonical">`.

- A workspace spec that keeps the `NG_SUPPORTED_LOCALES` build define of every localized web app in step with its `i18n` block (`SUPPORTED_LOCALES` reads it for the language switcher and the hreflang alternates).

`robots.txt` is a static file in each app's `public/` folder and points at the sitemap.

Run the specs with `npx jest -c tools/seo/jest.config.ts`.
