import { desktop } from '../dist/src/desktop.js';
const pid = Number(process.argv[2]);
const output = process.argv[3];
await desktop('menu', { pid, command: 59 });
for (const automationId of ['513', '1025', '1'])
  await desktop('invoke', { pid, automationId, class: 'Button' });
await desktop('set_value', { pid, automationId: '1148', class: 'Edit', value: output });
await desktop('invoke', { pid, automationId: '1', class: 'Button' });
console.log(output);
