# agenstra-frontend-ui-reference-combobox

Field for a name or an id with suggestions: `agenstra-reference-combobox`. People can always type a value of their own.

- `options` is a list that is already there. `loader` asks for one when the field is opened for the first time.
- Where somebody may not list the entries (401, 403), the field stays usable and shows a hint.

```html
<agenstra-reference-combobox inputId="branch" [value]="branch()" (valueChange)="branch.set($event)" [loader]="loader" />
```
