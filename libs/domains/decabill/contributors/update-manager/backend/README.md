# @decabill/update-manager

Updates of customer servers: a service add-on with pending updates, upgrades, held packages, automatic updates and restarts. The pages are in [`@decabill/update-manager-console`](../console/README.md).

## Terms

| Term            | Meaning                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------- |
| Package manager | apt, dnf, snap, Flatpak or Homebrew. Others that are found are only listed                    |
| System manager  | The package manager of the operating system (apt or dnf). Only it has automatic updates       |
| Overview        | The state of all package managers, read live from the server                                  |
| Summary         | The short state of the last check in the database. Lists, conditions and notices read it      |
| Run             | One update task on the server, for example an upgrade. A service has one running task at most |
| Tooling         | The packages that the add-on itself needs on the server                                       |
| Held package    | A package that upgrades skip                                                                  |

## Special rules

- A task runs detached on the server, so it survives a lost connection. A job reads its state and output until it has ended.
- Two tasks at the same time are prevented by a unique index in the database, not only by a check before.
- Package names from requests are checked against a strict pattern and quoted in scripts. Answers of the server are untrusted and parsed strictly.
- Notices about security updates and restarts have a resolve key per service, so they disappear once the server is up to date.
