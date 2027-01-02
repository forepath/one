# API description

Areas and contributors describe their routes and live messages in their own library, in `src/spec/openapi.yaml` and `src/spec/asyncapi.yaml`. This tool puts them into the description of the application:

```bash
npx nx run decabill-backend-billing-manager:api-description
```

The result is in `dist/api-description/<application>`. The backend (for the MCP server), the API client, and the documentation site use it, and their targets create it first.

- A part only has `paths` or `channels` and `operations`, and `components`. Title, servers and sign-in belong to the application.
- A part may point to components of the application and of other parts, for example `#/components/schemas/ErrorResponse`.
- The same name in two files and a reference that nobody describes stop the build.
