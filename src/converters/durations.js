'use strict';
// Shared helpers: split a length expressed in 16th notes into alphaTex durations.
// Each entry: [length in 16ths, alphaTex duration, dotted]
const PARTS = [
  [16, 1, false], [12, 2, true], [8, 2, false], [6, 4, true],
  [4, 4, false], [3, 8, true], [2, 8, false], [1, 16, false],
];

/** Split `len` sixteenths (starting at `pos` inside the bar) into note values. */
function splitLength(len) {
  const out = [];
  let rest = len;
  while (rest > 0) {
    const p = PARTS.find(([l]) => l <= rest);
    out.push({ dur: p[1], dotted: p[2], len: p[0] });
    rest -= p[0];
  }
  return out;
}

module.exports = { splitLength };
