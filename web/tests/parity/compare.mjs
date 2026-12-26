import { createInterface } from 'node:readline';
import { next, previous, normalize, format, drop } from '../../site/core.mjs';

const rows = createInterface({ input: process.stdin });
const action = (t) => t === 'next' ? -1 : t === 'previous' ? -2 : t;
let count = 0, mismatches = 0;
for await (const line of rows) {
  const x = JSON.parse(line);
  const cues = normalize(x.raw.map(time => ({ time })), x.d);
  const actual = [
    action(next(x.p, cues, x.d)), action(previous(x.p, cues)), drop(x.p, x.d),
    format(x.p), format(x.p, false), cues.map(point => point.time)
  ];
  const expected = [x.next, x.previous, x.drop, x.time, x.seconds, x.cues];
  if (JSON.stringify(expected) !== JSON.stringify(actual)) {
    mismatches++;
    if (mismatches <= 3) console.error({ input: x, actual, expected });
  }
  count++;
}
console.log({ scenarios: count, comparisons: count * 6, mismatches });
if (mismatches || count !== 25000) process.exitCode = 1;
