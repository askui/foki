/*airy*/
// A long paragraph of an agent becomes one sentence and a list. Short words before a colon become bold. The page and the phone (server/text.mjs) have the same lines: change both.
const airy=t=>String(t||'').split('\n').map(l=>{const s=l.trim(),o=[];if(s.length<200||/^([-*•#>|]|\d+[.)]\s)/.test(s))return l;
  for(const p of s.split(/(?<=[.!?]["')]?)\s+(?=["(`*]*[A-Z\u00c0-\u00dd0-9])/))if(o.length&&(p.length<12||/(^|[\s(])(e\.g|i\.e|z\.B|bzw|ca|approx|vs|etc|No|Nr|Dr|Mr|Mrs|Ms|St|[A-Z])\.$/.test(o.at(-1))))o[o.length-1]+=' '+p;else o.push(p);
  const b=p=>p.replace(/^([A-Z\u00c0-\u00dd][^\s:.!?*`]*(?: [^\s:.!?*`]+){0,4}):\s+(?=\S)/,'**$1:** ');return o.length<3?l:[b(o[0]),'',...o.slice(1).map(p=>'- '+b(p))].join('\n')}).join('\n');
/*/airy*/
export { airy };
