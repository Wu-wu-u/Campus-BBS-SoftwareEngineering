const assert = require('node:assert/strict');
const { createServer, createState } = require('../server/auth-service.cjs');

async function main() {
  const server = createServer(createState());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const samples = [];
    const results = await Promise.all(Array.from({ length: 100 }, async () => {
      const started = performance.now();
      const response = await fetch(`${base}/api/health`);
      samples.push(performance.now() - started);
      return response.status;
    }));
    assert.ok(results.every(status => status === 200));
    samples.sort((a, b) => a - b);
    const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
    console.log(JSON.stringify({ requests: samples.length, errors: 0, p95Ms: Number(p95.toFixed(2)), note: '本地单进程健康检查冒烟，不是生产 SLA 或并发容量结论' }));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
