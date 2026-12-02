// Code editor (Monaco) and its document validators: import from this entry point so other apps do not bundle Monaco / yaml.
export {
  FPC_MONACO_THEME_DARK,
  FPC_MONACO_THEME_LIGHT,
  FpcCodeEditorComponent,
  fpcApplyMonacoTheme,
  fpcLineDecorations,
  fpcMonacoTheme,
} from './lib/code-editor/code-editor.component';
export type {
  FpcCodeEditorLanguage,
  FpcCodeLineHighlight,
  FpcCodeLineHighlightKind,
} from './lib/code-editor/code-editor.component';
export { fpcJsonValidator, fpcYamlValidator } from './lib/code-editor/code-editor.validators';
export type {
  FpcCodeDiagnostic,
  FpcCodeDiagnosticSeverity,
  FpcCodeEditorValidator,
  FpcDocumentIssue,
  FpcDocumentValidator,
} from './lib/code-editor/code-editor.validators';
