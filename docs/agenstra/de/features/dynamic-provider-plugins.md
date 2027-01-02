<!-- nav: Dynamische Provider-Plugins -->

# Dynamische Provider-Plugins

> Neue Pakete gehören in `AGENSTRA_CONTRIBUTORS`. Sie werden geprüft, bevor sie laufen, siehe [Pakete](./packages.md). Die Variablen auf dieser Seite funktionieren weiterhin.

Agenstra-Backends können über kommagetrennte `DYNAMIC_*`-Umgebungsvariablen **zusätzliche Provider-Implementierungen zur Laufzeit** registrieren. Derselbe Mechanismus unterstützt **eingebaute** Pakete (im Deploy-Graph des App-Images enthalten) und **nachträglich hinzugefügte** Plugins (in einen Container-Pfad eingehängt oder installiert, ohne das Image neu zu bauen).

Diese Seite behandelt nur die Backends von **Agenstra**: **Agent-Controller** und **Agent-Manager**. Plugins für Zahlungsdienstleister und die Abrechnungsoberfläche sind in der Produktdokumentation von Decabill beschrieben.

## Übersicht

Mehrere Registries akzeptieren einen statischen, eingebauten Satz plus optionale Plugins:

| Backend          | Umgebungsvariable                  | Kritikalität | Registriert                               |
| ---------------- | ---------------------------------- | ------------ | ----------------------------------------- |
| Agent-Controller | `DYNAMIC_PROVISIONING_PROVIDERS`   | kritisch     | Provider für Cloud-Bereitstellung         |
| Agent-Controller | `DYNAMIC_CONTEXT_IMPORT_PROVIDERS` | optional     | Provider für den Import externen Kontexts |
| Agent-Manager    | `DYNAMIC_CHAT_FILTERS`             | optional     | Chat-Filter-Plugins                       |

`DYNAMIC_AGENT_PROVIDERS` wird nicht mehr gelesen. Pakete in `AGENSTRA_CONTRIBUTORS` des Agent-Managers können KI-Assistenten und Chat-Filter ergänzen, siehe [Pakete entwickeln](./building-packages.md).

Gemeinsame Einstellungen:

| Variable                          | Zweck                                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------------- |
| `DYNAMIC_PROVIDERS_FAIL_FAST`     | Bei `true` brechen **kritische** Registries den Start bei Ladefehlern ab                 |
| `DYNAMIC_PROVIDER_PLUGIN_PATH`    | Absolutes Plugin-Stammverzeichnis im Container (nachträgliches Laden)                    |
| `DYNAMIC_PROVIDER_PLUGIN_INSTALL` | Kommagetrennte `npm install`-Ziele, die beim Start in den Plugin-Pfad installiert werden |

Die Implementierung liegt in `@forepath/shared/backend/util-dynamic-provider-registry`. Export-Vertrag, API-Oberfläche und Sicherheitsregeln sind in den folgenden Abschnitten beschrieben.

## Auflösungsreihenfolge

Für jeden `DYNAMIC_*`-Eintrag geht der Loader so vor:

1. **Eingebaut** löst das Paket aus `/app/package.json` auf (Graph aus dem Image-Build / `nx run <app>:prune`).
2. **Plugin-Pfad** sucht das Paket anhand des `name` in `package.json` unter `DYNAMIC_PROVIDER_PLUGIN_PATH` (unmittelbare Unterverzeichnisse und `node_modules` nach der Installation beim Start).
3. **Fehler** protokolliert den Fehler und überspringt den Eintrag oder bricht den Start ab, wenn die Registry **kritisch** ist und `DYNAMIC_PROVIDERS_FAIL_FAST=true` gilt.

Existiert dasselbe Paket an beiden Stellen, hat die eingebaute Variante Vorrang.

```mermaid
flowchart TD
    env["DYNAMIC_*-Eintrag"] --> parse[parseProviderPackageSpec]
    parse --> resolve[resolveProviderLoadTarget]
    resolve --> baked{"In /app eingebaut?"}
    baked -->|ja| loadBaked[loadProviderModule]
    baked -->|nein| plugin{"Plugin-Pfad gesetzt?"}
    plugin -->|ja| index["Nach package.json-Name indexieren"]
    index --> loadPlugin["Aus dem Dateisystem laden"]
    plugin -->|nein| fail["Überspringen oder Fail-Fast"]
    loadBaked --> register[registerDynamicProviders]
    loadPlugin --> register
```

## Konfigurationsformat

```bash
# alias=@package/specifier (package name whether baked-in or mounted)
DYNAMIC_PROVISIONING_PROVIDERS=acme=@forepath/agenstra/backend/provisioning-acme

# PascalCase alias selects a named class export from the package
DYNAMIC_CHAT_FILTERS=AcmeFilter=@forepath/agenstra/backend/chat-filter-acme

# bare specifier
DYNAMIC_CHAT_FILTERS=@forepath/agenstra/backend/chat-filter-acme

# file: entry (directory relative to DYNAMIC_PROVIDER_PLUGIN_PATH)
DYNAMIC_PROVISIONING_PROVIDERS=acme=file:provisioning-acme
```

Erlaubte Präfixe für Paketnamen: `@forepath/`, `@agenstra/`. Kombinieren Sie im selben Eintrag nicht `file:` mit einem `@forepath/`-Specifier.

## Vertrag für Plugin-Pakete

Externe Pakete müssen eines der folgenden exportieren:

1. **`createProvider`** (bevorzugt). `(moduleRef: ModuleRef) => T | Promise<T>`
2. **Benannte PascalCase-Klasse** über den Alias des Eintrags oder `package.json`:

```json
{
  "forepath": {
    "providerExport": "AcmeProvisioningProvider"
  }
}
```

Deklarieren Sie Nest- und Host-Abhängigkeiten als **peerDependencies**, damit sie aus `/app/node_modules` aufgelöst werden.

Generische Exporte `provider` / `Provider` werden für produktive Plugin-Pakete nicht akzeptiert.

## Eingebaute Plugins (Image-Build)

1. Nehmen Sie das Provider-Paket in den Deploy-Graph der Backend-App auf (`implicitDependencies`, Import-Kante oder gekürzte `package.json`).
2. Setzen Sie die passende `DYNAMIC_*`-Variable.
3. Bauen Sie das Container-Image neu (`nx run <app>:api-container-image`).

Prüfen Sie nach `nx run <app>:prune`, ob das Paket unter `dist/apps/agenstra/<app>/package.json` oder `workspace_modules/` erscheint.

## Nachträglich hinzugefügte Plugins (ohne Neubau des Images)

Verwenden Sie diesen Weg, wenn Betreiber Provider hinzufügen, **nachdem** das Image bereits existiert.

1. Bauen Sie das Plugin (`nx build <plugin-lib>`), um kompiliertes JS und `package.json` zu erzeugen.
2. Stellen Sie das Plugin bereit:
   - **Einhängen**: Kopieren Sie den Ordner auf dem Host nach `./provider-plugins/` (Compose hängt ihn unter `/var/lib/forepath/provider-plugins` ein, wenn Sie Plugins aktivieren), und/oder
   - **Installieren**: Setzen Sie `DYNAMIC_PROVIDER_PLUGIN_INSTALL` (siehe unten).
3. Setzen Sie `DYNAMIC_PROVIDER_PLUGIN_PATH` auf `/var/lib/forepath/provider-plugins` (oder einen anderen absoluten Pfad Ihrer Wahl im Container).
4. Setzen Sie `DYNAMIC_*` so, dass es auf den **Namen** des Pakets oder ein `file:`-Verzeichnis verweist.
5. Starten Sie den Container neu.

Ist `DYNAMIC_PROVIDER_PLUGIN_PATH` gesetzt, führt der API-Entrypoint beim Start `install-provider-plugins.js` vor `main.js` aus. Schlägt die Installation fehl, schlägt auch der Container-Start fehl.

### Format der Installation beim Start

```bash
# Registry package (requires .npmrc / token in image or mounted secret)
DYNAMIC_PROVIDER_PLUGIN_INSTALL=@forepath/agenstra-provisioning-acme@1.2.0

# Paths under the plugin root (absolute or relative to plugin path)
DYNAMIC_PROVIDER_PLUGIN_INSTALL=file:/var/lib/forepath/provider-plugins/acme.tgz,file:provisioning-acme

# Mixed
DYNAMIC_PROVIDER_PLUGIN_INSTALL=file:acme.tgz,@forepath/agenstra/backend/chat-filter-acme@2.0.0
```

Compose hängt `./provider-plugins` mit Lese- und Schreibzugriff ein, wenn Plugins aktiviert sind. Verwenden Sie `:ro` nur, wenn die Plugins vorab kopiert wurden und `DYNAMIC_PROVIDER_PLUGIN_INSTALL` nicht gesetzt ist.

### Prüfen

```bash
docker exec <container> node -e "require('/var/lib/forepath/provider-plugins/node_modules/@forepath/...')"
```

Alternativ suchen Sie in den Start-Logs nach `DynamicProviderRegistry` bzw. Fehlern des Loaders.

## Verhalten bei Fehlern beim Start

| Kritikalität der Registry | `DYNAMIC_PROVIDERS_FAIL_FAST` | Bei Ladefehler                          |
| ------------------------- | ----------------------------- | --------------------------------------- |
| optional                  | beliebig                      | Protokollieren und Eintrag überspringen |
| kritisch                  | nicht gesetzt / `false`       | Protokollieren und Eintrag überspringen |
| kritisch                  | `true`                        | Start abbrechen                         |

**Produktion:** Setzen Sie `DYNAMIC_PROVIDERS_FAIL_FAST=true`, wenn `DYNAMIC_PROVISIONING_PROVIDERS` nicht leer ist.

## Sicherheit

- Der Paket-`name` in indexierten `package.json`-Dateien muss eines der erlaubten Präfixe verwenden (`@forepath/`, `@agenstra/`).
- `file:`-Pfade werden ausschließlich unterhalb von `DYNAMIC_PROVIDER_PLUGIN_PATH` aufgelöst; Pfade mit `..` und Pfade außerhalb des Plugin-Stammverzeichnisses werden abgelehnt (`realpath`-Prüfung).
- Installationen aus privaten Registries erfordern eine vom Betreiber bereitgestellte `.npmrc` oder eingehängte Tokens; der Loader verwaltet keine Registry-Authentifizierung.

## Wo die einzelnen Registries verwendet werden

### Agent-Controller

- **Bereitstellung** [Server-Bereitstellung](./server-provisioning.md) listet die eingebauten Provider auf; `DYNAMIC_PROVISIONING_PROVIDERS` fügt weitere für `GET /api/clients/provisioning/providers` und die Bereitstellungsabläufe hinzu.
- **Kontext-Import** [Atlassian-Import](./atlassian-import.md) ist eingebaut; `DYNAMIC_CONTEXT_IMPORT_PROVIDERS` kann weitere Import-Backends hinzufügen oder ihn ersetzen.

### Agent-Manager

- **KI-Assistenten** [Agentenverwaltung](./agent-management.md); nur Pakete in `AGENSTRA_CONTRIBUTORS` können sie ergänzen.
- **Chat-Filter** [Nachrichtenfilter](./message-filters.md); `DYNAMIC_CHAT_FILTERS` fügt dem Manager Filter-Implementierungen hinzu. Neue Filter gehören in `AGENSTRA_CONTRIBUTORS`.

## Docker Compose (optionale Plugins)

`DYNAMIC_PROVIDER_PLUGIN_PATH` ist in Compose **standardmäßig nicht gesetzt**. Aktivieren Sie nachträglich hinzugefügte Plugins ausdrücklich:

```yaml
environment:
  DYNAMIC_PROVIDER_PLUGIN_PATH: /var/lib/forepath/provider-plugins
  DYNAMIC_PROVIDER_PLUGIN_INSTALL: ${DYNAMIC_PROVIDER_PLUGIN_INSTALL:-}
volumes:
  - ./provider-plugins:/var/lib/forepath/provider-plugins
```

Der Mount hat Lese- und Schreibzugriff, damit `DYNAMIC_PROVIDER_PLUGIN_INSTALL` `package.json` und `node_modules` schreiben kann. Verwenden Sie `:ro` nur, wenn die Plugins vorab kopiert wurden und die Installation beim Start deaktiviert ist.

Siehe [Docker-Bereitstellung](../deployment/docker-deployment.md) und [Anwendungen](../applications/README.md).

## Weiterführende Dokumentation

- **[Umgebungskonfiguration](../deployment/environment-configuration.md)** Referenz der `DYNAMIC_*`-Variablen
- **[Server-Bereitstellung](./server-provisioning.md)** Eingebaute Provider für die Bereitstellung
- **[Agentenverwaltung](./agent-management.md)** Agent-Typen und Lebenszyklus
- **[Atlassian-Import](./atlassian-import.md)** Eingebauter Provider für den Kontext-Import
- **[Deployments](./deployment.md)** Eingebaute CI/CD-Provider (GitHub Actions, GitLab CI, Jenkins) auf dem Controller. Weitere kommen mit [Paketen](./packages.md)
- **[Backend Agent Controller](../applications/backend-agent-controller.md)** Umgebungsvariablen und Compose des Controllers
- **[Backend Agent Manager](../applications/backend-agent-manager.md)** Umgebungsvariablen und Compose des Managers
