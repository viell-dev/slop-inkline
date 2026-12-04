import { spawnSync } from "node:child_process";
import { readFileSync, appendFileSync } from "node:fs";
const file = process.argv[2];
const actions = JSON.parse(
  readFileSync(file === undefined || file === "-" ? 0 : file, "utf8"),
);
const run = (cmd, args) => {
  const r = spawnSync(cmd, args.map(String), {
    env: { ...process.env, DISPLAY: ":99" },
    encoding: "utf8",
  });
  if (r.error !== undefined) throw r.error;
  if (r.status !== 0) throw new Error(r.stderr || `${cmd}: ${r.status}`);
};
let seed = 7;
const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
for (const a of actions) {
  const start = Date.now();
  if (a.shot) run("import", ["-window", "root", a.shot]);
  else if (a.crop)
    run("convert", [
      a.crop,
      "-crop",
      a.geometry,
      "+repage",
      "-resize",
      "200%",
      a.out,
    ]);
  else if (a.key) run("xdotool", ["key", "--clearmodifiers", a.key]);
  else if (a.type !== undefined)
    run("xdotool", ["type", "--clearmodifiers", "--delay", "25", "--", a.type]);
  else if (a.click || a.move) {
    run("xdotool", ["mousemove", ...(a.click ?? a.move)]);
    if (a.click) run("xdotool", ["click", a.button ?? 1]);
  } else if (a.stroke) {
    const p = a.stroke;
    const args = ["mousemove", ...p[0], "mousedown", "1", "sleep", "0.03"];
    for (let i = 1; i < p.length; i++) {
      const [x, y] = p[i - 1];
      const [u, v] = p[i];
      const n = Math.max(2, Math.ceil(Math.hypot(u - x, v - y) / 6));
      for (let j = 1; j <= n; j++) {
        const t = j / n;
        args.push(
          "mousemove",
          Math.round(x + (u - x) * t + (random() - 0.5) * 2),
          Math.round(y + (v - y) * t + (random() - 0.5) * 2),
          "sleep",
          "0.015",
        );
      }
    }
    try {
      run("xdotool", [...args, "mouseup", "1"]);
    } finally {
      run("xdotool", ["mouseup", "1"]);
    }
  } else if (a.wait) run("sleep", [a.wait / 1000]);
  else throw new Error("Unknown action");
  appendFileSync(
    "/out/os-actions.jsonl",
    JSON.stringify({
      at: new Date(start).toISOString(),
      ms: Date.now() - start,
      action: a,
    }) + "\n",
  );
}
