<!-- nav: Server-Bereitstellung -->

# Server-Bereitstellung

Automatisierte Bereitstellung von Cloud-Servern über cloud-init, wenn Tarife Infrastruktur-Provider enthalten.

## Übersicht

Enthält eine [Abonnement](./subscriptions.md)-Bestellung einen [Servicetyp](./service-types-and-plans.md) mit aktivierter Bereitstellung, geht der Billing Manager so vor:

1. Er prüft die Verfügbarkeit beim Provider
2. Er reserviert einen Hostnamen in der Hostnamen-Zone des Mandanten (siehe [DNS](./dns-manager.md#hostnamen-von-services))
3. Er legt einen Cloud-Server beim gewählten Provider aus dem bei der Bestellung ermittelten Betriebssystem-Image an
4. Er führt cloud-init aus, um Docker zu installieren und den mitgelieferten Produkt-Stack bereitzustellen
5. Er legt den DNS-A-Record über den DNS-Provider der Zone an, sofern eine Hostnamen-Zone (oder die bisherige Konfiguration) besteht
6. Er speichert die Server-ID des Providers an der Abonnementposition

## Unterstützte Provider

Die eingebauten Provider Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure und dataforest sind **Contributoren** mit einer eigenen Bibliothek (`libs/domains/shared/contributors/<provider>/backend`). Jeder beschreibt den Provider und bringt einen Client für dessen API mit. Agenstra nutzt dieselben. Alle teilen sich `compatibilityGroup: host-cloud-init`, sodass ein Servicetyp sie als austauschbare Optionen anbieten kann (siehe [Provider-Auswahl durch Kunden](./customer-provider-selection.md)). Der Host-Code verteilt die Aufrufe über `ProvisioningDispatchService` und `ProviderCatalogDispatchService` (unbekannte Provider-IDs oder fehlende Hooks führen zu einem **sicheren Abbruch**).

Ein Provider ist nur mit einem vollständigen Satz Zugangsdaten nutzbar, siehe [Nutzbare Provider](./customer-provider-selection.md#nutzbare-provider).

#### Hetzner

- **Provider-ID:** `hetzner`
- **Erfordert:** `HETZNER_API_TOKEN`
- **Konfigurationsschlüssel:** `location` oder `region`, `serverType` (erforderlich), optional `firewallId`
- **Servertypen:** Werden live aus `GET /service-types/providers/hetzner/server-types` geladen
- **Betriebssystem-Images:** System-Images aus `GET /service-types/providers/hetzner/os-images` (Image-Referenz = kanonische ID, z. B. `ubuntu-26.04`)
- **Firewall:** Die Firewall aus `firewallId` ist Teil der Anfrage, die den Server erstellt

#### DigitalOcean

- **Provider-ID:** `digital-ocean`
- **Erfordert:** `DIGITALOCEAN_API_TOKEN`
- **Konfigurationsschlüssel:** `region` (erforderlich), `serverType` (erforderlich)
- **Servertypen:** Werden live aus `GET /service-types/providers/digital-ocean/server-types` geladen
- **Betriebssystem-Images:** Distributions-Images aus `GET /service-types/providers/digital-ocean/os-images` (Image-Referenz = Slug, z. B. `ubuntu-26-04-x64`)
- **Verfügbarkeit:** Wird wie bei den anderen Providern vor einer Bestellung je Region geprüft

#### Vultr

- **Provider-ID:** `vultr`
- **Erfordert:** `VULTR_API_KEY`
- **Konfigurationsschlüssel:** `region`, `serverType` (beide erforderlich)
- **Betriebssystem-Images:** Ubuntu, Debian, AlmaLinux, Rocky Linux, CentOS Stream

#### Akamai (Linode)

- **Provider-ID:** `linode`
- **Erfordert:** `LINODE_API_TOKEN`
- **Konfigurationsschlüssel:** `region`, `serverType` (beide erforderlich)
- **Betriebssystem-Images:** Ubuntu, Debian, AlmaLinux, Rocky Linux, CentOS Stream

#### AWS

- **Provider-ID:** `aws`
- **Erfordert:** `AWS_PROVISIONING_ACCESS_KEY_ID`, `AWS_PROVISIONING_SECRET_ACCESS_KEY`
- **Konfigurationsschlüssel:** `region`, `serverType` (beide erforderlich), optional `diskSizeGb`, `subnetId`, `securityGroupId`
- **Betriebssystem-Images:** Ubuntu 22.04, 24.04, 26.04, Debian 12, 13

#### Azure

- **Provider-ID:** `azure`
- **Erfordert:** `AZURE_PROVISIONING_TENANT_ID`, `AZURE_PROVISIONING_CLIENT_ID`, `AZURE_PROVISIONING_CLIENT_SECRET`, `AZURE_PROVISIONING_SUBSCRIPTION_ID`
- **Konfigurationsschlüssel:** `region`, `serverType` (beide erforderlich), optional `diskSizeGb`, `networkSecurityGroupId`
- **Betriebssystem-Images:** Ubuntu 22.04, 24.04, 26.04, Debian 13

#### dataforest

- **Provider-ID:** `dataforest`
- **Erfordert:** `DATAFOREST_API_TOKEN`, `DATAFOREST_PROJECT_ID`
- **Konfigurationsschlüssel:** `region`, `serverType` (beide erforderlich)
- **Betriebssystem-Images:** die Linux-Images aus dem Katalog von dataforest, die SSH-Schlüssel und User-Data annehmen (dataforest nennt Ubuntu, Debian, AlmaLinux und Rocky Linux; die Versionen stammen aus dem Live-Katalog)

#### Hinweise zu Vultr, Akamai (Linode), AWS, Azure und dataforest

Berechtigungen und Kontingente:

- **AWS:** Zugriffsschlüssel eines IAM-Benutzers mit diesen Aktionen: `ec2:DescribeRegions`, `DescribeInstanceTypes`, `DescribeInstanceTypeOfferings`, `DescribeImages`, `DescribeSubnets`, `DescribeVpcs`, `DescribeInstances`, `DescribeNetworkInterfaces`, `DescribeAddresses`, `DescribeSecurityGroups`, `RunInstances`, `StartInstances`, `StopInstances`, `RebootInstances`, `TerminateInstances`, `ModifyInstanceAttribute`, `CreateSecurityGroup`, `AuthorizeSecurityGroupIngress`, `DeleteSecurityGroup`, `CreateNetworkInterface`, `DeleteNetworkInterface`, `AllocateAddress`, `AssociateAddress`, `ReleaseAddress` und `CreateTags` (alle `ec2:`), dazu `cloudwatch:GetMetricData` und `pricing:GetProducts`. Jeder Server belegt eine Elastic-IP-Adresse; AWS erlaubt standardmäßig 5 pro Region, erhöhen Sie daher zuerst das Kontingent **EC2-VPC Elastic IPs**. Angeboten werden nur Regionen, die im Konto aktiviert sind.
- **Azure:** App-Registrierung mit Clientgeheimnis und der Rolle **Mitwirkender** (Contributor) auf dem Abonnement. Registrieren Sie im Abonnement die Ressourcenanbieter `Microsoft.Compute`, `Microsoft.Network` und `Microsoft.Insights`. Jeder Server erhält eine eigene Ressourcengruppe.
- **Vultr:** API-Schlüssel. Geben Sie in der Zugriffskontrolle des Schlüssels die ausgehende IP-Adresse des Backends frei.
- **Akamai (Linode):** Persönliches Zugriffstoken mit Lese- und Schreibzugriff auf Linodes.
- **dataforest:** Persönliches Zugriffstoken des Teams, das das Team lesen sowie Server („Seeds“) anlegen, ändern und löschen darf, und die ID des Projekts, zu dem sie gehören (`GET /team` der dataforest-API listet sie auf). Das Team muss vollständig eingerichtet sein (Status `ready`). dataforest begrenzt die Anzahl der Server je Team und erhöht die Grenze auf Anfrage.

Unterschiede zu Hetzner und zu DigitalOcean:

- **Regionale Servertypen:** Typen und Preise werden je Region gelesen (`GET /service-types/providers/{id}/server-types?region=`).
- **Preise:** Die Preise von AWS und Azure enthalten den Server, die Systemfestplatte und die öffentliche IPv4-Adresse, aber keinen Traffic. Vultr, Akamai (Linode) und AWS nennen Preise in USD, die zum EZB-Kurs umgerechnet werden; Azure-Preise werden in EUR gelesen. Die Preise von dataforest sind Nettopreise in EUR und enthalten die öffentliche IPv4-Adresse, die dataforest gesondert berechnet.
- **Systemfestplatte (AWS, Azure):** `diskSizeGb` am Tarif, Standard 32 GB.
- **Firewall:** Wie bei Hetzner ist eingehender Traffic beim Provider vollständig offen, und der Host verwaltet seine Firewall selbst über das Add-on [Netzwerk](./network-manager.md). AWS und Azure benötigen eine Sicherheitsgruppe: Decabill legt je Server eine an, die allen eingehenden Traffic erlaubt, sofern der Tarif keine nennt (`securityGroupId` bzw. `networkSecurityGroupId` als vollständige Ressourcen-ID). `subnetId` wählt bei AWS ein Subnetz; ohne Angabe gilt die Standard-VPC. Subnetze und Gruppen gehören zu einer Region und einem Konto, setzen Sie sie daher nur in Tarifen mit fester Region.
- **Größenänderung:** Server bei Vultr und dataforest lassen sich nur vergrößern.
- **Stoppen:** Server bei dataforest werden zuerst heruntergefahren; der Strom wird nur abgeschaltet, wenn das System nicht innerhalb von 45 Sekunden herunterfährt.
- **Verlorene Antworten:** Eine Bestellung bei dataforest wird mit demselben Idempotenzschlüssel wiederholt, sodass eine Zeitüberschreitung nie zu einem zweiten Server führt.

> Vultr, Akamai (Linode), AWS, Azure und dataforest wurden gegen einen Simulator ihrer dokumentierten APIs getestet, nicht gegen echte Konten. Führen Sie eine Testbestellung im eigenen Konto durch, bevor Sie sie anbieten.

Weitere Cloud-Backends lassen sich über [Dynamische Provider-Plugins](./dynamic-provider-plugins.md) hinzufügen (`DYNAMIC_BILLING_PROVIDER_METADATA` für reine Admin-Metadaten oder `DYNAMIC_BILLING_PROVIDER_MODULES` mit vollständigen `provision`-Hooks und optionalem `nestModule`).

### Betriebssystem-Image

Das Server-Image ist nicht mehr fest vorgegeben. Jede Bestellung ermittelt eine providerneutrale Image-ID (zum Beispiel `ubuntu-26.04`) aus dem Standard des Tarifs, der Wahl des Kunden (sofern der Tarif sie erlaubt) und den Kompatibilitätslisten der Bereitstellungsoption und der Add-ons; die Abonnementposition speichert sie zusammen mit der Image-Referenz des Providers (Hetzner `ubuntu-26.04`, DigitalOcean `ubuntu-26-04-x64`). `provision` erhält beide als `osImage` und `osImageProviderRef`.

- Standard-Image ohne Konfiguration: **`ubuntu-26.04`**. Server, die vor der Betriebssystemwahl bereitgestellt wurden, sind als `ubuntu-22.04` erfasst; ältere, noch nicht bereitgestellte Positionen erhalten den Standard.
- Die eingebaute Bereitstellung (Server ohne Bereitstellung und die integrierten Stacks Agenstra Controller, Agenstra Manager und Decabill Billing) funktioniert auf Ubuntu ab 22.04, Debian ab 12 und der Enterprise-Linux-Familie Rocky Linux, AlmaLinux und CentOS Stream ab 9 (`ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9`): Pakete kommen über apt oder dnf, Docker über Dockers Installationsskript (apt) oder das Docker-CE-Repository (dnf), SSH nutzt den sftp-Server und Dienstnamen des Images, SELinux-Kennzeichnungen werden wiederhergestellt, ein aktives firewalld bekommt die Web-Ports geöffnet und Certbot erneuert über einen systemd-Timer. Tarife mit diesen Optionen lassen nur diese Images zu. Fedora und openSUSE unterstützt die eingebaute Bereitstellung nicht.
- Die Serverinformationen enthalten das Image (`metadata.osImage`, `metadata.osImageName`).

Siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md).

## Ablauf der Bereitstellung

```mermaid
sequenceDiagram
    participant API as Billing Manager
    participant P as Cloud-Provider
    participant S as Server
    participant DNS as DNS-Provider

    API->>P: Server anlegen (cloud-init-User-Data)
    P->>S: VM bereitstellen
    S->>S: "cloud-init: Docker + Stack"
    P-->>API: serverId + IP
    API->>DNS: createRecord(A hostname.zone, publicIp)
    API->>API: Abonnementposition auf aktiv setzen
```

## Mitgelieferter Produkt-Stack

Cloud-init installiert Docker CE und stellt auf der Instanz einen docker-compose-Stack bereit. Integrierte Servicearten:

| Service-ID            | Stack                                                                                                                                                                                                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agenstra-controller` | PostgreSQL (pgvector), Valkey, OpenSearch, Agenstra Controller API (api/worker/scheduler), Agent Console, Nginx + Certbot unter `/opt/agent-controller`. Stellt `MCP_OAUTH_PUBLIC_BASE_URL` (`http://{fqdn}:3100`) und ein zufälliges `MCP_OAUTH_CALLBACK_SECRET` für die OAuth-Callbacks der Environment-MCPs bereit. |
| `agenstra-manager`    | PostgreSQL, Agenstra Manager API, Nginx unter `/opt/agent-manager`                                                                                                                                                                                                                                                     |
| `decabill-billing`    | PostgreSQL, Valkey, OpenSearch, Decabill Billing API (api/worker/scheduler), Billing Console, Nginx + Certbot unter `/opt/decabill-billing`                                                                                                                                                                            |

Die Container teilen sich ein festgelegtes Anwendungsverzeichnis auf dem Host (meist unter `/opt/`). Umgebungsvariablen für Authentifizierung, Datenbankverbindung und produktspezifische Einstellungen werden aus der angeforderten Konfiguration des Abonnements in die generierte Compose-Datei eingesetzt.

### Server ohne Bereitstellung

Tarife können auch die Option **keine Bereitstellung** anbieten (`service: none`). Der Server wird dann ohne Produkt-Stack und ohne Skript angelegt. Seine User-Data setzen nur die SSH-Grundabsicherung: den generierten Plattformschlüssel in den `authorized_keys` von root, deaktivierte Passwort-Authentifizierung und eine auf Schlüssel beschränkte Root-Anmeldung. Diese Einstellungen stehen im Drop-in `00-decabill-hardening.conf` und überschreiben damit Drop-ins des Images wie `50-cloud-init.conf`. Kunden zeigen den Zugangsschlüssel wie gewohnt auf der Serviceseite an. Script-Skripte von Add-ons werden weiterhin angehängt. Der Update-Job überspringt diese Elemente. Siehe [Skripte](./scripts.md#verknüpfung-mit-tarifen).

OpenSearch läuft bei `agenstra-controller` und `decabill-billing` mit einem Knoten, ist nur an das Compose-Netzwerk gebunden (ohne Host-Port) und erhält während cloud-init die Einstellung `vm.max_map_count=262144`. Bereits bereitgestellte Hosts übernehmen dies nicht allein durch ein Image-Pull; stellen Sie den Host neu bereit oder ersetzen Sie seine Compose-Datei.

Auf `agenstra-manager`-Hosts installiert cloud-init direkt nach Docker eine fest versionierte, per Prüfsumme verifizierte gVisor-Version. Sie registriert die Docker-Runtimes `runsc-systrap` und `runsc-systrap-hostnet`, die die Container-Isolationsstufe **sandboxed** für Agenstra-Umgebungen ermöglichen. Die Standard-Runtime von Docker bleibt `runc`.

Bietet der Host Hardware-Virtualisierung (`/dev/kvm` oder eine CPU mit `vmx` / `svm`, deren KVM-Module sich laden lassen), registriert cloud-init zusätzlich `runsc-kvm` und `runsc-kvm-hostnet` für die Stufe **sandboxed-kvm** (gVisor auf seiner KVM-Plattform). Auf dem Host werden weder libvirt noch QEMU installiert. Dasselbe `/dev/kvm` ermöglicht auch die Stufe **microvm** (eine KVM-microVM pro Umgebung). Cloud-init bereitet sie zuerst und unabhängig von gVisor vor, sodass sie auch dann verfügbar ist, wenn die gVisor-Installation fehlschlägt. Die Stufe benötigt sonst nichts auf dem Host, da libvirt und QEMU im microVM-Worker-Image enthalten sind, das der Agent Manager herunterlädt. Server bei Hetzner oder DigitalOcean stellen KVM normalerweise nicht bereit, daher bieten diese Hosts nur `sandboxed` an. Bei den anderen Providern hängt es vom Servertyp ab.

Beide Schritte sind optional und lassen die Bereitstellung nie fehlschlagen. Bei einem Fehler werden sie zurückgerollt; ein KVM-Fehler rollt nur die KVM-Runtimes zurück, und der Host behält alles, was er einrichten konnte (mindestens Standard-Docker).

**SSH-Zugang:** Jedes bereitgestellte Element erhält ein neu generiertes ed25519-Schlüsselpaar. Der private Schlüssel wird verschlüsselt am Element gespeichert, und der Kunde kann ihn einmalig anzeigen. Der öffentliche Schlüssel gelangt auf diesen Wegen auf den Server:

- **Beim Anlegen über die Provider-API (Hetzner, DigitalOcean, Akamai (Linode), dataforest):** Akamai (Linode) und dataforest nehmen den Schlüssel direkt entgegen. Bei Hetzner oder DigitalOcean wird er als temporäre SSH-Key-Ressource registriert und beim Anlegen des Servers übergeben. Direkt danach wird er gelöscht, auch wenn das Anlegen fehlschlägt. Der Server behält den Schlüssel, und im Konto sammeln sich keine Schlüssel an. Mit einem SSH-Schlüssel vergibt der Provider kein Root-Passwort. Lässt sich der Schlüssel nicht registrieren, wird die Bereitstellung nur mit User-Data fortgesetzt und eine Warnung protokolliert.
- **Als zusätzlicher cloud-config-Teil der User-Data (Vultr, AWS, Azure):** Er richtet den Schlüssel für root ein, bevor das Skript läuft.
- **In den User-Data:** Jedes generierte Skript schreibt den Schlüssel in die `authorized_keys` von root und installiert das sshd-Drop-in `00-decabill-hardening.conf` (`PasswordAuthentication no`, `KbdInteractiveAuthentication no`, `PermitRootLogin prohibit-password`). Vor dem Neustart von sshd prüft es die Konfiguration mit `sshd -t`. Das Drop-in wird vor Drop-ins des Images wie `50-cloud-init.conf` einsortiert, daher gelten seine Werte. Eigene Vorlagen im Modus `user-data-template` sind das eigene Skript des Admins; für sie gilt nur der Schlüssel aus der Provider-API oder dem zusätzlichen Teil.

**Abruf der User-Data:** Generierte Skripte können die User-Data-Grenzen der Anbieter überschreiten. Anbieter mit `supportsRemoteUserData` (alle eingebauten Provider, deren Server standardmäßig eine öffentliche Netzwerkschnittstelle haben) erhalten deshalb statt des vollständigen Skripts ein kleines Startskript fester Größe, sobald `BILLING_PUBLIC_API_URL` gesetzt ist:

1. Bei der Bereitstellung speichert Decabill das vollständige Skript (User-Data des Stacks inklusive angehängter Add-on-Skripte) verschlüsselt als Payload. Zusätzlich erzeugt es ein einmaliges Bootstrap-Token, von dem nur der SHA-256-Hash gespeichert wird.
2. Beim ersten Start ruft das Startskript die Payload ausschließlich per HTTPS über `GET {BILLING_PUBLIC_API_URL}/public/scripts/payloads/{id}` ab (Startskripte von vor der Umbenennung in „Skripte“ nutzen `/public/cloud-init/payloads/{id}`, das als veralteter Alias weiter bedient wird). Das Token sendet es im Header `X-Decabill-Bootstrap-Token`, den Mandanten in `X-Tenant`. Solange das Netzwerk noch nicht bereit ist, wiederholt es den Abruf etwa zehn Minuten lang.
3. Das Startskript prüft die SHA-256-Prüfsumme der Payload, die im Startskript eingebettet ist, und bestätigt den Empfang (`POST …/ack`). Die Bestätigung löscht Payload und Token auf dem Server. Anschließend führt das Startskript die Payload aus tmpfs (`/run/decabill-bootstrap`) aus und löscht sie danach. Der Exit-Code der Payload wird zum Exit-Code des Startskripts.
4. Ohne Bestätigung kann die Payload höchstens 5-mal abgerufen werden. Sie läuft nach `BILLING_SCRIPT_PAYLOAD_TTL_MINUTES` ab (Standard 60), und der Job `script-payload-cleanup.coordinator` löscht sie. Payloads werden außerdem gelöscht, wenn die Bereitstellung scheitert, bevor ein Server existiert, und wenn der Service entfernt wird.

Jede Ablehnung (unbekannte ID, falsches Token, abgelaufen, Grenze erreicht, bereits bestätigt) antwortet mit `404`, und die Routen sind auf 60 Anfragen pro Minute und Client begrenzt. Hinter einem Reverse Proxy setzen Sie `TRUST_PROXY`, damit die Grenze je Server gilt und nicht für die Adresse des Proxys. Administratoren sehen Bereitstellungsart und Status (Abruf ausstehend, abgerufen, bestätigt, abgelaufen) in den Servicedetails. Bei Abruf enthalten die beim Anbieter gespeicherten User-Data und die Instanz-Metadaten nur das Startskript, nicht die generierten Geheimnisse.

Das vollständige Skript bleibt wie bisher in den User-Data des Anbieters, wenn einer dieser Fälle zutrifft:

- Der Anbieter ist nicht entsprechend gekennzeichnet.
- `BILLING_PUBLIC_API_URL` ist leer oder nicht `https:`.
- `BILLING_SCRIPT_REMOTE_DELIVERY` ist `false`.
- Die User-Data sind kein ausführbares Skript, etwa ein `#cloud-config`-User-Data-Template.

**Grenzen für User-Data (direkte Übermittlung):** Die Provider begrenzen die User-Data, die sie annehmen:

| Provider        | Grenze                                               |
| --------------- | ---------------------------------------------------- |
| Hetzner         | 32768 Zeichen (als Klartext übermittelt)             |
| DigitalOcean    | 64 KiB                                               |
| Vultr           | 64 KiB (angenommen, vom Provider nicht dokumentiert) |
| Akamai (Linode) | 65535 Byte, base64-kodiert                           |
| AWS             | 16 KiB                                               |
| Azure           | 65535 Byte, base64-kodiert                           |
| dataforest      | 32 KiB                                               |

User-Data über der Grenze werden in der ersten dieser Formen übermittelt, die hineinpasst:

1. Komprimiert (gzip); cloud-init entpackt sie auf dem Server. dataforest unterstützt diese Form nicht.
2. Als selbstentpackendes Skript: ein kleines Shell-Skript, das das ursprüngliche Skript komprimiert enthält, es nach `/run` entpackt, ausführt und wieder entfernt. Das geht nur mit Skripten, nicht mit `#cloud-config`-Templates.

Nur wenn sie auch dann zu groß sind, wird die Bestellung abgelehnt, bevor ein Server entsteht. Bei Abruf gelten diese Grenzen nur für das Startskript (etwa 1,5 KiB).

Früher bereitgestellte Hosts erhalten neue Isolations-Runtimes mit dem nächsten geplanten Update (siehe [Update-Scheduler für Abonnementpositionen](#update-scheduler-für-abonnementpositionen)). Siehe [Agenstra-Container-Isolationsstufen](../../../agenstra/en/features/container-isolation.md).

Betreiber wählen Serviceart und Image-Tags über die Konfiguration von Servicetyp und Tarif; der Update-Scheduler lädt regelmäßig die neuesten getaggten Images.

**Auslieferung über den Node-Agent:** Ist `BILLING_NODE_AGENT_DELIVERY` aktiv, erhalten Anbieter mit `supportsNodeAgent` (alle eingebauten Provider) nur den Agent-Installer (selbst inline oder über das Startskript). Das erzeugte Skript wird zum ersten eingeplanten Vorgang des Agents, der Exit-Code und Ausgabe zurückmeldet (`node_action.failed` bei Fehlern). Siehe [Node-Agent](./node-agent.md).

## Benutzerdefinierte Serviceart

Tarife können `providerConfigDefaults.service` auf `custom` setzen und auf die ID einer Skript verweisen. Dieser Weg stellt einen einzelnen Docker-Service bereit, der durch eine Admin-Vorlage definiert ist, statt der mitgelieferten Stacks agenstra-controller, agenstra-manager oder decabill-billing.

Benutzerdefiniertes cloud-init installiert Docker und startet einen Compose-Service mit aufgelösten Umgebungsvariablen. Es installiert weder Nginx noch Certbot noch die mitgelieferten PostgreSQL- und Produkt-Container. Der Update-Scheduler für Abonnementpositionen überspringt benutzerdefinierte Positionen.

Metadaten der Umgebungsvariablen, die Admin-Oberfläche und das Verhalten des Bestellformulars beschreibt **[Skripte](./scripts.md)**.

## TLS und DNS

TLS verwendet Let's Encrypt über Certbot, das cloud-init installiert (pip/venv unter `/opt/certbot`):

- Ein erstes Bootstrap-Zertifikat wird mit OpenSSL erzeugt, damit Nginx sofort starten kann
- Produktivzertifikate werden mit `certbot certonly --webroot` für den FQDN der Instanz (`<hostname>.<Hostnamen-Zone>`) angefordert
- Bei Erfolg wechselt Nginx auf die Zertifikatspfade von Let's Encrypt
- Automatische Erneuerung per Crontab mit einem Deploy-Hook, der den Nginx-Container neu lädt

Der A-Record entsteht in der **Hostnamen-Zone** des Mandanten (Administration → Anbieter → DNS) über den DNS-Provider dieser Zone. Die Position speichert Zone und Record-ID, sodass der Rückbau den Record aus der Zone löscht, in der er angelegt wurde. Ohne Hostnamen-Zone gelten weiterhin die bisherigen Einstellungen `CLOUDFLARE_ZONE_ID` und `DNS_BASE_DOMAIN`; beim Start werden sie für Mandanten ohne Zonen einmalig als Plattformzone mit Hostnamen-Markierung übernommen. Fehlt beides, wird kein Record angelegt (nur eine Warnung), und der Server wird trotzdem bereitgestellt. Siehe [DNS](./dns-manager.md).

Umgebung:

| Variable                       | Zweck                                                                                                          |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `LETS_ENCRYPT_EMAIL`           | E-Mail-Adresse des ACME-Kontos                                                                                 |
| `BILLING_DEFAULT_DNS_PROVIDER` | DNS-Provider für neue Zonen (Standard `cloudflare`)                                                            |
| `CLOUDFLARE_API_TOKEN`         | Cloudflare-API-Token (Mandanten-Einstellung, kein Neustart)                                                    |
| `CLOUDFLARE_ZONE_ID`           | Bisherige Konfiguration: Zone für die A-Records, wenn keine Hostnamen-Zone besteht                             |
| `DNS_BASE_DOMAIN`              | Bisherige Konfiguration: Basisdomain für Hostnamen und Zertifikate ohne Hostnamen-Zone (Standard `spirde.com`) |

Cloud-init wartet, bis der DNS-A-Record (`proxied: false`) auf den Host auflöst, bevor es das Zertifikat anfordert.

## SSH-Zugang

Die Bereitstellungsvorlagen konfigurieren SSH für den Betriebszugang. Schlüsselbasierte Authentifizierung ist aktiviert; Passwort-Authentifizierung ist in der generierten `sshd`-Konfiguration deaktiviert.

Der private Bereitstellungsschlüssel wird verschlüsselt an der Abonnementposition gespeichert und von der Plattformautomatisierung genutzt (Updates, Add-ons, Hilfsfunktionen zur Größenänderung). Kunden, die direkten Zugriff auf die Maschine benötigen, können diesen Schlüssel **einmalig** anzeigen über:

`GET /subscriptions/{subscriptionId}/items/{itemId}/ssh-access-key`

Eine erfolgreiche Anzeige setzt `sshAccessGranted` am Element (aus `ssh_access_granted_at`), liefert den privaten OpenSSH-Schlüssel einmalig und sperrt weitere Anzeigen (`409`). Das Ansehen des Schlüssels kann den technischen Support für diesen Service einschränken. Das Übersichts-Dashboard zeigt vor der Anzeige einen Hinweis zur Bestätigung und nach der Freigabe des Zugangs ein Badge.

Bei erfolgreicher Anzeige werden ein Webhook (`subscription.ssh_access_granted`) und eine E-Mail an den Kunden gesendet, beide nur mit Metadaten (nie mit dem Schlüssel). Die E-Mail bittet den Empfänger, sich an den Support zu wenden, falls er die Aktion nicht selbst ausgeführt hat.

### Pinning des SSH-Host-Schlüssels

SSH-Verbindungen der Plattform (Anmeldeprobe bei der Bereitstellung, Updates von Positionen, Add-on-Skripte, Container) prüfen den Host-Schlüssel des Servers. Die Provider-APIs geben keine Host-Schlüssel heraus, daher verwendet Decabill **Trust on First Use**: Die erste erfolgreiche Verbindung nach der Bereitstellung pinnt den SHA-256-Fingerabdruck (`SHA256:...`, verschlüsselt gespeichert in `ssh_host_key_fingerprint` der Abonnementposition), und jede spätere Verbindung muss denselben Schlüssel vorweisen. Bei einem abweichenden Schlüssel wird die Verbindung mit einer klaren Fehlermeldung und einem Fehlerprotokolleintrag abgelehnt (möglicher Man-in-the-Middle-Angriff oder wiederverwendete IP-Adresse). Wird für das Element ein neuer Server bereitgestellt, wird der Pin gelöscht. Nach einem legitimen Schlüsselwechsel (neu aufgebauter oder wiederhergestellter Server) setzt ein Admin oder Manager den Pin mit `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/reset-ssh-host-key` zurück (Scope `subscriptions:admin`, wird auditiert); die nächste Verbindung pinnt den neuen Schlüssel. Der Fallback zum Ausschalten über das Gastsystem bei DigitalOcean (ohne Kontext einer Abonnementposition) prüft keine Host-Schlüssel.

**Akzeptiertes Risiko [DR-001](../security/accepted-risks.md#dr-001-bereitstellungs-ssh-skript-vorlagen):** Cloud-init kann für die Automatisierung beim ersten Start Root-SSH-Zugang konfigurieren und `authorized_keys` für root installieren. Zu den ausgleichenden Maßnahmen gehören Netzwerkbeschränkungen, Schlüsselrotation und Zugang über einen Bastion-Host. Siehe [Sicherheit (Akzeptierte Risiken)](../security/accepted-risks.md).

## Verschachtelte Bereitstellungs-Token

Optionale `requestedConfig`-Schlüssel bei der Abonnementbestellung ermöglichen es der bereitgestellten Instanz, selbst weitere Server bereitzustellen:

- `hetznerApiToken` - Hetzner-API-Token, das in die Umgebung der Instanz eingefügt wird
- `digitaloceanApiToken` - DigitalOcean-API-Token, das in die Umgebung der Instanz eingefügt wird

Verwenden Sie diese nur, wenn der Produkt-Stack eine verschachtelte Cloud-Automatisierung benötigt.

## Serverinformationen und -steuerung

Nach der Bereitstellung:

- `GET /subscriptions/{subscriptionId}/items/{itemId}/server-info` - Live-Status aus der Provider-API
- Starten, Stoppen und Neustarten über Aktions-Endpoints (siehe [Dashboard und Serversteuerung](./dashboard-and-server-control.md))

## Update-Scheduler für Abonnementpositionen

Ein Scheduler im Hintergrund verbindet sich im Abstand von `SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL` (Standard 24 Stunden) per SSH (Schlüssel an der Abonnementposition gespeichert) mit jedem bereitgestellten Host und führt aus:

```bash
docker compose up -d --pull=always
```

im Anwendungsverzeichnis. Dadurch werden die neuesten Container-Images geladen und die Services neu erstellt. Fehler werden auf dem Host unter `/var/log/agent-controller-update.log`, `/var/log/decabill-billing-update.log` oder dem entsprechenden Pfad der jeweiligen Serviceart protokolliert.

Auf `agenstra-manager`-Hosts aktualisiert das Update zuerst die Container-Isolations-Runtimes. Es schreibt das aktuelle Skript zur Host-Vorbereitung nach `/opt/agent-manager/agenstra-gvisor.sh` und führt `install` aus. Hosts, die bereitgestellt wurden, bevor es eine Isolationsstufe gab (z. B. `sandboxed-kvm`), erhalten sie auf diesem Weg, sofern der Host sie unterstützt.

Die Aktualisierung ist idempotent. Sie lädt nur Docker neu, laufende Umgebungen werden also nicht neu gestartet. Sie lässt das Update nie fehlschlagen: Ein Fehler wird als Warnung protokolliert, der Host behält seine bisherigen Runtimes, und der Agent Manager prüft, was er tatsächlich ausführen kann. Neue Runtimes erscheinen sofort in den Fähigkeiten des Managers, wenn das Update den Manager neu erstellt hat. Andernfalls erscheinen sie bei seiner nächsten geplanten Prüfung oder über **Isolation erneut prüfen** in der Konsole.

Der Update-Befehl schlägt fehl (Exit-Code ungleich null, `ERROR: Update failed` im Log), wenn `docker compose` fehlschlägt oder das Anwendungsverzeichnis fehlt.

## Benachrichtigungen zum Ergebnis der Bereitstellung

Wenn eine Abonnementposition die Cloud-Bereitstellung abschließt (oder sie fehlschlägt), veröffentlicht Decabill:

| Event                           | Wann                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `subscription.provisioned`      | Das Element erreicht nach dem Anlegen des Servers `provisioningStatus=active` (enthält itemId, hostname, service, providerReference) |
| `subscription.provision_failed` | Die Bereitstellung schlägt fehl (enthält itemId, errorMessage, optional providerReference; nie Konfigurationsgeheimnisse)            |

Siehe [Webhooks](./webhooks.md).

## Löschen des Servers am Ende eines Dienstes

Endet ein Abonnement (Kündigung, Widerruf, Ablauf), werden seine Server beim Anbieter gelöscht. Lehnt der Anbieter das ab (abgelehnte oder fehlende Zugangsdaten, Ausfall, gesperrter Server), endet das Abonnement trotzdem und Decabill versucht es weiter: nach 5 Minuten, 15 Minuten, 1 Stunde und 6 Stunden, danach einmal täglich, bis der Server gelöscht ist.

- **Action Center:** Der Server erscheint ab dem ersten Fehlschlag unter "Server nicht gelöscht", mit seiner ID beim Anbieter und dessen Fehlermeldung.
- **Benachrichtigung:** Admins und Manager werden benachrichtigt, wenn auch die erste Wiederholung fehlschlägt (Event `subscription.service.deletion_failed`), und sobald der Server gelöscht ist (`subscription.service.deletion_resolved`). Kunden werden nicht benachrichtigt.
- **Manuelle Aktionen:** Das Abonnement unter **Administration > Abonnements** öffnen und das Menü des Dienstes verwenden. **Löschung erneut versuchen** startet sofort einen Versuch. **Als gelöscht markieren** beendet die Wiederholungen ohne Aufruf des Anbieters, für Server, die dort bereits gelöscht wurden. Decabill nimmt das nie von selbst an: Ein Anbieter antwortet auch dann mit "nicht gefunden", wenn die Zugangsdaten zu einem anderen Konto gehören.

Löschungen, die vor der Installation dieser Funktion fehlgeschlagen sind, werden nicht automatisch wiederholt und haben keinen Eintrag im Action Center. Die betroffenen Dienste zeigen in der Dienstliste des Abonnements "Server nicht gelöscht"; dort stehen dieselben Aktionen zur Verfügung.

Für Server im eigenen Cloud-Konto eines Kunden gelten andere Regeln, siehe [Kunden-Cloud-Konten](./customer-cloud-accounts.md).

## Optionale Instanzkonfiguration

Die `requestedConfig` eines Abonnements kann den Authentifizierungsmodus des bereitgestellten Stacks (`users`, `api-key`, `oidc`, `saml`), SMTP-Einstellungen sowie Git- oder API-Zugangsdaten enthalten, soweit das Tarifschema dies zulässt. Die Werte werden sicher über die User-Data in die Umgebung der generierten Compose-Datei übergeben.

## API-Endpoints

| Methode | Pfad                                                                                         | Zweck                                |
| ------- | -------------------------------------------------------------------------------------------- | ------------------------------------ |
| GET     | `/service-types/providers`                                                                   | Provider und Schemas auflisten       |
| GET     | `/service-types/providers/{providerId}/server-types`                                         | Servertypen und Preise               |
| POST    | `/availability/check`                                                                        | Kapazitätsprüfung vor der Bestellung |
| GET     | `/subscriptions/.../server-info`                                                             | Live-Metadaten des Servers           |
| POST    | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/retry-server-deletion` | Verbliebenen Server jetzt löschen    |
| POST    | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/mark-server-deleted`   | Wiederholungen der Löschung beenden  |

Die Bereitstellung selbst wird intern durch die Abonnement- und Nachbestellungs-Services ausgelöst, nicht über einen eigenständigen öffentlichen Endpoint.

## Weiterführende Dokumentation

- **[Abonnements](./subscriptions.md)** Bestellablauf
- **[Nachbestellungen](./backorders.md)** Erneuter Versuch, wenn keine Kapazität verfügbar ist
- **[DNS](./dns-manager.md)** DNS-Zonen, Hostnamen-Zone und DNS-Provider
- **[Servicetypen und Tarife](./service-types-and-plans.md)** Provider-Schemas
- **[Betriebssystemwahl durch Kunden](./customer-os-image-selection.md)** Betriebssystem-Images je Bestellung
- **[Dashboard und Serversteuerung](./dashboard-and-server-control.md)** Energieaktionen
- **[Sicherheit (Akzeptierte Risiken)](../security/accepted-risks.md)** **DR-001** SSH bei der Bereitstellung
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Schemas für Serverinformationen

---

_Bereitgestellte Instanzen gehören dem abonnierenden Kunden im aktuellen Mandantenkontext._
