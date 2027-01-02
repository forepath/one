# decabill-frontend-ui-server-resources

What the console and add-ons show about a server: output of commands and logs, the range of charts, and limits for containers.

| Part                              | For                                                                                                   |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `decabill-log-output`             | Highlighted output. With `live` the end stays in view and new lines are announced                     |
| `decabill-metric-range-selector`  | Time range of chart sections                                                                          |
| `decabill-resource-limits-fields` | CPU, memory and process limits. They are written into the given rows, `changed` tells about it        |
| `formatBytes`, `formatPercent`    | Sizes and shares as they are shown everywhere                                                         |
| `toLimitsRow`, `fromLimitsRow`    | Between limits and what somebody types. Memory that is no whole MiB stays as it is until it is edited |

- The texts are in the console application, as for the other `ui` libraries of Decabill.
- Nothing here knows a service, an add-on or the API.
