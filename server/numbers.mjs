// Finds charts and tables on the page "Numbers" that have no value for a period that is over. The daily run gets this list, so that no chart stays old without a word.
// The page has the same rule in nLate(): change both.
const DAY = 864e5, ISO = /^\d{4}-\d\d-\d\d$/, MON = /^\d{4}-\d\d$/;
export function late(b, today) {
  const x = b?.type === 'chart' ? b.x || [] : b?.type === 'table' ? (b.rows || []).map(r => r?.[0]) : [], l = [...x].map(String).sort(), n = l.length; if (n < 3) return null;
  if (l.every(d => MON.test(d))) { const m = d => +d.slice(0, 4) * 12 + +d.slice(5, 7), miss = m(today) - m(l[n - 1]) - 1; return miss > 1 ? { last: l[n - 1], miss, step: 'month' } : null; } // books are ready some weeks after the month
  if (!l.every(d => ISO.test(d))) return null; const t = l.map(d => Date.parse(d + 'T00:00:00Z')), step = Math.round((t[n - 1] - t[n - 2]) / DAY); if (![1, 7].includes(step) || t.some((v, i) => i && Math.round((v - t[i - 1]) / DAY) !== step)) return null;
  const miss = Math.floor((Date.parse(today + 'T00:00:00Z') - t[n - 1]) / DAY / step) - 1; return miss > 0 && (step > 1 || miss > 1) ? { last: l[n - 1], miss, step: step === 1 ? 'day' : 'week' } : null;
}
// The text for the agent
export function lateText(numbers, today, closed = []) {
  const L = (numbers?.sections || []).flatMap(s => (s.blocks || []).map(b => [s, b, late(b, today)])).filter(x => x[2]), shut = closed.length ? 'You have no function for these connected tools: ' + closed.join(', ') + '. If a number needs one of them, leave the number as it is and name the tool in the brief and in `result`.' : '';
  if (!L.length) return shut ? '\n\n' + shut : '';
  return '\n\nThese charts and tables on the page "Numbers" miss periods that are over. Bring each one up to date in step 5:\n' + L.map(([s, b, l]) => '- section `' + s.id + '`, "' + (b.title || b.type) + '": last ' + l.step + ' ' + l.last + ', ' + l.miss + ' missing').join('\n') + (shut ? '\n' + shut : '');
}
