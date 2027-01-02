# decabill-frontend-util-contributor-host

What a contributor may use from the Decabill console, and where it can add something. Part of the host API: extensions may use it under a license of their choice.

## Places where a contributor can add something

| Function                               | Adds                                                  |
| -------------------------------------- | ----------------------------------------------------- |
| `serviceTabUi`                         | Tab on the detail page of a service                   |
| `customerTaskUi`                       | Words for the tasks on the dashboard of customers     |
| `dnsAccountSectionUi`, `dnsZonePageUi` | Domains of an own DNS account, page of one DNS zone   |
| `pageTabUi`                            | Tab on the detail page of another contributor         |
| `navigationUi`                         | Pages of an area in the sidebar. Not for contributors |
| `offeredServiceUi`, `offeredDialogUi`  | A service or a dialog that other contributors can use |

## What the console gives

| Name                                                                                  | For                                                             |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `decabillCustomerSelect`                                                              | Field in which staff choose a customer                          |
| `decabillCodeEditor`                                                                  | The code editor. It is loaded when it is shown                  |
| `PAGE_TABS`, `decabillPageTab`                                                        | The tabs others add to an own detail page                       |
| `CONTRIBUTOR_OFFERS`                                                                  | Finds what others offer, `null` when nobody offers it           |
| `decabillOfferedDialog`                                                               | Shows a dialog of another contributor, loaded when it is opened |
| `contributorPageLink`, `recordTabLink`                                                | Links to pages of contributors                                  |
| `decabillAccountSelect`                                                               | Field in which staff choose an account                          |
| `decabillSupplierSelect`                                                              | Field in which staff choose a supplier                          |
| `decabillReferenceFields`, `decabillReferenceOrderFields`, `decabillReferenceSummary` | References of a customer: in a form, in an order, as text       |
| `decabillCurrencyPrices`                                                              | Prices in other currencies                                      |
| `decabillLinkedDocuments`                                                             | Documents that belong to an entry                               |
| `decabillTurnoverChart`                                                               | Turnover of a customer or a supplier                            |
| `decabillOwnProfileDialog`                                                            | Dialog in which customers edit their own profile                |

## Using something of another contributor

The contributor that offers something names it in its `api` library, next to the types:

```ts
export const SAMPLE_CONSOLE = consoleOffer<SampleConsole>('sample', 'console');
```

Its root file says where it is: `offeredServiceUi(SAMPLE_CONSOLE, () => import('./services/sample-console.service').then((m) => m.SampleConsoleService))`. Others only know the `api` library and ask for it: `await inject(CONTRIBUTOR_OFFERS).find(SAMPLE_CONSOLE)`. The other contributor can be missing, so the answer can be `null`.
