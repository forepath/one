# shared-frontend-ui-code-editor

Editor for code and configuration files: `fpc-code-editor`. The library brings Monaco, so only pages that need an editor
load it. Those pages need `provideMonacoEditor()` in their route and the worker files in the application (see the target
`stage-monaco-assets`).

```html
<fpc-code-editor language="yaml" height="24rem" framed [value]="compose()" (valueChange)="compose.set($event)" />
```

- `documentId` names the text, such as the path of a file. With a new name the undo steps start anew.
- `revealLine` brings a line into view, `suggestions` completes words, `readOnly` forbids changes.
- `undoLabel` and `redoLabel` are the texts of the buttons. Further buttons go into `[fpcCodeEditorActions]`.
