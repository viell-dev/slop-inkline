import { readFile, writeFile } from "node:fs/promises";

import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    log: { type: "string", default: "/out/hand-log.jsonl" },
    out: { type: "string" },
    attempts: { type: "string" },
  },
});
const totals = new Map();
for (const line of (await readFile(values.log, "utf8")).split(/\r?\n/)) {
  if (!line.trim()) continue;
  const { label = null, note = "", at, ms, counts, actions } = JSON.parse(line);
  const end = new Date(Date.parse(at) + ms).toISOString();
  const row = totals.get(label) ?? {
    strokes: 0,
    shapes: 0,
    looksBefore: 0,
    looksAfter: 0,
    undos: 0,
    looks: 0,
    shots: 0,
    keys: 0,
    clicks: 0,
    setupClicks: 0,
    setupKeys: 0,
    setupTyped: 0,
    mostInOneCommand: 0,
    editorClosed: false,
    ms: 0,
    first: at,
    last: end,
  };
  row.first = at < row.first ? at : row.first;
  row.last = end > row.last ? end : row.last;
  row.ms += ms;
  row.note = note || row.note || "";
  row.undos += counts.undoButton ?? 0;
  row.keys += counts.key ?? 0;
  // One log record is one command. Nobody has seen a look before the command
  // that made it ends, so a look with a gesture after it in the same command
  // does not count as a look before that gesture.
  const gestures = (action) =>
    (action.strokes ?? Number("stroke" in action)) + (action.shapes ?? 0);
  const lastGesture = actions.findLastIndex((action) => gestures(action) > 0);
  row.mostInOneCommand = Math.max(
    row.mostInOneCommand,
    actions.reduce((sum, action) => sum + gestures(action), 0),
  );
  for (const [index, action] of actions.entries()) {
    const strokes = action.strokes ?? Number("stroke" in action);
    const shapes = action.shapes ?? 0;
    const clicks = "click" in action ? (action.count ?? 1) : 0;
    const hasGesture = strokes + shapes > 0;
    if (!hasGesture && row.strokes + row.shapes === 0) {
      row.setupClicks += action.onDrawing ? 0 : clicks;
      row.setupKeys += Number("key" in action);
      row.setupTyped += "type" in action ? String(action.type).length : 0;
    }
    if ("look" in action) row.looks++;
    else if ("shot" in action) row.shots++;
    if ("look" in action || "shot" in action) {
      if (row.strokes + row.shapes === 0)
        row.looksBefore += Number(index > lastGesture);
      else if (!row.editorClosed) row.looksAfter++;
    }
    if (hasGesture) {
      row.looksAfter = 0;
      row.editorClosed = false;
    }
    if (
      action.editorClosed ||
      /^(?:Escape|(?:Mod|Ctrl)\+(?:Shift\+)?Enter)$/i.test(action.key ?? "")
    )
      row.editorClosed = true;
    row.strokes += strokes;
    row.shapes += shapes;
    row.clicks += clicks;
    if (/^(?:Mod|Ctrl)\+Z$/i.test(action.key ?? "")) row.undos++;
  }
  totals.set(label, row);
}
// Copying by eye means a look before the first stroke, one after the last,
// and no more than a few strokes between two looks.
const mostBetweenLooks = 3;
function blind(r) {
  if (r.strokes + r.shapes === 0) return "n/a";
  const reasons = [
    r.looksBefore ? null : "no look before",
    r.looksAfter ? null : "no look after",
    r.mostInOneCommand > mostBetweenLooks
      ? `${r.mostInOneCommand} in one command`
      : null,
  ].filter(Boolean);
  return reasons.length ? `yes: ${reasons.join(", ")}` : "no";
}
const rows = [
  [
    "label",
    "strokes",
    "shapes",
    "gestures",
    "looksBefore",
    "looksAfter",
    "gesturesPerLook",
    "blind",
    "undos",
    "ruled looks",
    "plain shots",
    "key presses",
    "clicks",
    "setupClicks",
    "setupKeys",
    "setupTyped",
    "mostInOneCommand",
    "hand seconds",
    "first",
    "last",
    "note",
  ].join("\t"),
];
for (const [label, r] of totals) {
  rows.push(
    [
      label ?? "(none)",
      r.strokes,
      r.shapes,
      r.strokes + r.shapes,
      r.looksBefore,
      r.looksAfter,
      r.looks + r.shots
        ? ((r.strokes + r.shapes) / (r.looks + r.shots)).toFixed(3)
        : "",
      blind(r),
      r.undos,
      r.looks,
      r.shots,
      r.keys,
      r.clicks,
      r.setupClicks,
      r.setupKeys,
      r.setupTyped,
      r.mostInOneCommand,
      (r.ms / 1000).toFixed(3),
      r.first,
      r.last,
      r.note.replace(/[\t\r\n]+/g, " "),
    ].join("\t"),
  );
}
const tsv = rows.join("\n") + "\n";
for (const file of new Set([values.out, values.attempts].filter(Boolean)))
  await writeFile(file, tsv);
process.stdout.write(tsv);
