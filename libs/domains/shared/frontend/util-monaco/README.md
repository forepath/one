# shared-frontend-util-monaco

Loads the Monaco editor on demand. `MonacoLoaderService.load()` fetches the bundled copy from
`assets/monaco/min/vs` once; `state()` drives the loading and error placeholders, and `monaco()` is the API of the same
instance that `ngx-monaco-editor-v2` renders with.

Only import types from `monaco-editor` (`import type`, enforced by ESLint). A runtime import puts the whole editor on
the start of every route that reaches the importing file.

## Running unit tests

Run `nx test shared-frontend-util-monaco` to execute the unit tests.
