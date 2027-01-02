# util-html-pdf

Turns HTML into a PDF with Chromium. Scripts are switched off, and only fonts from the allowed hosts are loaded, because the
pages contain text that customers have entered.

Import `HtmlPdfModule` once in the application and inject `HtmlPdfRendererService`.

| Setting                      | Meaning                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| `PDF_RENDERER_ALLOWED_HOSTS` | Hosts for fonts, separated by commas. Without it the ones of Google Fonts, empty: none. |
| `PDF_RENDERER_NO_SANDBOX`    | `false` keeps the sandbox of Chromium on.                                               |

## License

This library is licensed under the **GNU Affero General Public License 3.0 (AGPL-3.0)** with an additional permission: you may combine it with our other parts, and extensions that only use the host API may have their own license. See [LICENSE](./LICENSE).
