/**
 * Baseline load-test script for Breefer Beacon API dry-run throughput.
 * Usage: node scripts/load-test.mjs [baseUrl] [concurrency] [requests]
 */
const baseUrl = process.argv[2] ?? 'http://localhost:4000';
const concurrency = Number(process.argv[3] ?? 10);
const totalRequests = Number(process.argv[4] ?? 100);

async function main() {
  const wfRes = await fetch(`${baseUrl}/api/workflows`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Breefer-CSRF': '1' },
    body: JSON.stringify({
      name: 'Load Test Workflow',
      description: 'Baseline dry-run throughput probe',
      nodes: [
        {
          id: 't1',
          type: 'breefer.manualTrigger',
          name: 'Trigger',
          position: { x: 80, y: 120 },
          parameters: { defaultPayload: { ping: true } },
        },
      ],
      edges: [],
    }),
  });
  if (!wfRes.ok) {
    throw new Error(`Failed to create load test workflow: ${wfRes.status}`);
  }
  const wf = await wfRes.json();

  const latencies = [];
  let completed = 0;
  let errors = 0;
  const startedAll = performance.now();

  async function worker() {
    while (true) {
      const idx = completed;
      if (idx >= totalRequests) break;
      completed += 1;

      const t0 = performance.now();
      try {
        const res = await fetch(`${baseUrl}/api/workflows/${wf.id}/run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Breefer-CSRF': '1' },
          body: JSON.stringify({ mode: 'dry_run', waitForCompletion: true }),
        });
        if (!res.ok) errors += 1;
      } catch {
        errors += 1;
      } finally {
        latencies.push(performance.now() - t0);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const totalMs = performance.now() - startedAll;
  latencies.sort((a, b) => a - b);

  const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
  const rps = (totalRequests / (totalMs / 1000)).toFixed(2);

  console.log(
    JSON.stringify(
      {
        baseUrl,
        totalRequests,
        concurrency,
        errors,
        totalMs: Math.round(totalMs),
        rps: Number(rps),
        p50Ms: Number(p50.toFixed(2)),
        p95Ms: Number(p95.toFixed(2)),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
