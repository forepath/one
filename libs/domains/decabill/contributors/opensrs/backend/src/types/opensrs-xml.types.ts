/** The OPS envelope of OpenSRS: nested associative arrays, lists and scalars. */
export type OpsValue = string | OpsValue[] | { [key: string]: OpsValue };

export type OpsRow = Record<string, OpsValue>;
