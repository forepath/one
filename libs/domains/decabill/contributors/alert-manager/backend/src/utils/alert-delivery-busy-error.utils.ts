/** Enough requests of this customer are running: the worker takes the message up again shortly. */
export class AlertDeliveryBusyError extends Error {}
