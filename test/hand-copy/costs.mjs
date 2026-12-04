import { readFile, writeFile } from "node:fs/promises";

import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    log: { type: "string", default: "/out/hand-log.jsonl" },
    out: { type: "string" },
  },
});
const totals = new Map();
for (const line of (await readFile(values.log, "utf8")).split(/\r?\n/)) {
  if (!line.trim()) continue;
  const { label = null, at, ms, counts, actions } = JSON.parse(line);
  const end = new Date(Date.parse(at) + ms).toISOString();
  const row = totals.get(label) ?? {
    strokes: 0,
    undos: 0,
    looks: 0,
    shots: 0,
    keys: 0,
    clicks: 0,
    ms: 0,
    first: at,
    last: end,
  };
  row.first = at < row.first ? at : row.first;
  row.last = end > row.last ? end : row.last;
  row.ms += ms;
  row.strokes += counts.stroke ?? 0;
  row.undos += counts.undoButton ?? 0;
  row.looks += counts.look ?? 0;
  row.shots += counts.shot ?? 0;
  row.keys += counts.key ?? 0;
  for (const action of actions) {
    if ("click" in action) row.clicks += action.count ?? 1;
    if (/^(?:Mod|Ctrl)\+Z$/i.test(action.key ?? "")) row.undos++;
  }
  totals.set(label, row);
}
const rows = [
  "label\tstrokes\tundos\truled looks\tplain shots\tkey presses\tclicks\thand seconds\tfirst\tlast",
];
for (const [label, r] of totals) {
  rows.push(
    [
      label ?? "(none)",
      r.strokes,
      r.undos,
      r.looks,
      r.shots,
      r.keys,
      r.clicks,
      (r.ms / 1000).toFixed(3),
      r.first,
      r.last,
    ].join("\t"),
  );
}
const tsv = rows.join("\n") + "\n";
if (values.out) await writeFile(values.out, tsv);
process.stdout.write(tsv);
