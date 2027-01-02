# @agenstra/atlassian

Imports issues of Jira as tickets and pages of Confluence as knowledge.

## Terms

| Term       | Meaning                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------ |
| Connection | Site and credentials. Administrators create them in the agent controller, which also stores them |
| JQL, CQL   | Search languages of Jira and Confluence. They choose what is imported                            |
| Cloud id   | Identifies a site at the shared address of the Atlassian API. It is looked up once               |
| Marker     | Remembers which ticket or page an item became, and its content at that time                      |

## Special rules

- Items that have not changed are left out. Items whose ticket or page was deleted in Agenstra do not come back.
- All pages land in one folder. Their hierarchy and their links become relations.
- An app connection only sends its access token to `api.atlassian.com`, never to the address of the site. Links to the next page of results are rewritten for that.
- Messages contain neither credentials nor answers of Atlassian.
- `ATLASSIAN_IMPORT_DISABLED` skips all imports. Connections can still be tested.
