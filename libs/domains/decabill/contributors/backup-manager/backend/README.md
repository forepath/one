# @decabill/backup-manager

Encrypted backups of services to the customer's own storage, with restore.

## Terms

| Term          | Meaning                                                                                        |
| ------------- | ---------------------------------------------------------------------------------------------- |
| Target        | Storage of the customer (S3, SFTP, FTPS, FTP, WebDAV), with its credentials                    |
| Plan          | What of a service is backed up, when, where to, and how long backups are kept                  |
| Backup or run | One attempt to back up. It holds the snapshots of its files, volumes and databases             |
| Set           | An encrypted repository on a target, with its own password. Full backups start a new set       |
| Safety backup | A backup that a restore makes first                                                            |
| Recovery kit  | Addresses and passwords of all sets of a service, to restore without Decabill                  |
| Packed script | A script that runs on the server on its own and writes its progress to a folder that we follow |

## Special rules

- The scripts in `utils/scripts` change data of customers. `backup-guard.utils.spec.ts` compares them with recorded
  hashes. Change a hash only together with a wanted change of a script.
- Credentials and passwords go to a server over stdin only, never in a script, a log or an event.
- Removing a service, a plan or the add-on never removes backups from the storage of the customer.
- One task at a time runs on a server, and one removal at a time in a set.
- Containers and the Application Store are optional. Backups asks them only when the service has them.
- The specs of `utils/scripts` run real shell scripts with a fake server. They need Bash and take a few minutes.
