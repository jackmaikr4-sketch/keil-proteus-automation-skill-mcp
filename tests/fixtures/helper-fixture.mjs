import readline from 'node:readline';
let count = 0;
for await (const line of readline.createInterface({ input: process.stdin })) {
  const r = JSON.parse(line);
  count++;
  if (r.action === 'crash') process.exit(7);
  if (r.action === 'timeout') {
    await new Promise(() => {});
    continue;
  }
  if (r.action === 'malformed') {
    console.log('invalid JSON');
    continue;
  }
  if (r.action === 'mismatch') {
    console.log(JSON.stringify({ requestId: 'wrong', result: {} }));
    continue;
  }
  if (r.action === 'slow') await new Promise((resolve) => setTimeout(resolve, 50));
  console.log(
    JSON.stringify({ requestId: r.requestId, result: { count, pid: process.pid, echo: r.text } }),
  );
}
