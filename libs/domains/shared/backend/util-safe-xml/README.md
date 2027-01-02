# shared-backend-util-safe-xml

Reads XML from outside: bank statements, exchange rates, GPS tracks. Small and strict on purpose.

```ts
const root = parseXml(text, { maxDepth: 16 });
const amount = textAt(root, 'Stmt', 'Ntry', 'Amt');
```

- Document types and entity definitions are refused, so a file can neither read other files nor grow without limit.
- Size, depth and number of elements are limited.
- `XmlParseError` has the `reason` and the line as `locator`. Names of elements are compared without their prefix.
