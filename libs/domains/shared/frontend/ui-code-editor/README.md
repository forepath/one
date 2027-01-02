# shared-frontend-ui-code-editor

Editor for code and configuration files: `fpc-code-editor`. Monaco is fetched when the first editor is
shown (`util-monaco`), never with the page. Until then the editor shows a placeholder, and after a failure a button to
try again. Pages with an editor need `provideMonacoEditor()` in their route and the worker files in the application (see the target
`stage-monaco-assets`).

```html
<fpc-code-editor language="yaml" height="24rem" framed [value]="compose()" (valueChange)="compose.set($event)" />
```

- `documentId` names the text, such as the path of a file. With a new name the undo steps start anew.
- `revealLine` brings a line into view, `suggestions` completes words, `readOnly` forbids changes.
- `undoLabel`, `redoLabel`, `loadingLabel`, `loadFailedLabel` and `retryLabel` are the texts. Further buttons go into `[fpcCodeEditorActions]`.
