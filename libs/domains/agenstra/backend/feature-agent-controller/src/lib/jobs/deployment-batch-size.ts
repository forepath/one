/** Running deployments asked about, and workflows whose history is fetched, per run of the job. */
export function deploymentBatchSize(): number {
  const parsed = parseInt(process.env.DEPLOYMENT_RUN_POLL_BATCH ?? '50', 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : 50;
}
