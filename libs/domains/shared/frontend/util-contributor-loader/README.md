# shared-frontend-util-contributor-loader

Loads the pages that installed packages add to a console, before its own pages are shown.

- The server of the console fetches the files from the backend and checks them (`ConsoleParts` in `util-express-server`). It lists them in the document.
- `loadConsoleParts` reads this list and imports each part. The console hands out its own copies of Angular, the component library and the host interfaces, so they exist only once. They are only loaded when there is a package with pages.
- A part that was built for another version of Angular, or that fails, is left out. The console works without it, and administrators see it on the page "Packages".
