// Prints the comparison's tables from out/<mode>/measurements.json: for each
// option, the brush width whose stroke is as heavy as the H's stem.
//
//   node tables.ts gray

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface StemMeasure {
  weight: number;
  peak: number;
}
interface LineMeasure {
  option: string;
  size: number;
  theme: string;
  h: StemMeasure;
  stems: Record<string, StemMeasure>;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2] ?? "gray";
const data = JSON.parse(
  await readFile(path.join(here, "out", mode, "measurements.json"), "utf8"),
) as { chromium: string; results: Record<string, LineMeasure[]> };

const labels: Record<string, string> = {
  today: "Today",
  snap: "1: snapped",
  area: "2: area filter",
  areaDark: "2 + darkening",
  fill: "3: from strokes",
};

function matching(line: LineMeasure): number | undefined {
  const points = Object.entries(line.stems)
    .map(([w, m]) => [Number(w), m.weight] as const)
    .sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < points.length - 1; i++) {
    const [w0, m0] = points[i]!;
    const [w1, m1] = points[i + 1]!;
    if ((m0 - line.h.weight) * (m1 - line.h.weight) <= 0 && m1 !== m0) {
      return w0 + ((line.h.weight - m0) / (m1 - m0)) * (w1 - w0);
    }
  }
  return undefined;
}

const cols = ["light", "dark"].flatMap((theme) =>
  [13, 16, 20].map((size) => ({ theme, size })),
);
for (const [dpr, lines] of Object.entries(data.results)) {
  console.log(`\n${dpr} (${mode} text, Chromium ${data.chromium})\n`);
  console.log(
    `| Option | ${cols.map((c) => `${c.theme} ${String(c.size)}`).join(" | ")} | Range |`,
  );
  console.log(`| --- |${" ---: |".repeat(cols.length + 1)}`);
  for (const option of Object.keys(labels)) {
    const values = cols.map((c) =>
      matching(
        lines.find(
          (l) =>
            l.option === option && l.theme === c.theme && l.size === c.size,
        )!,
      ),
    );
    const known = values.filter((v): v is number => v !== undefined);
    console.log(
      `| ${labels[option]!} | ${values.map((v) => (v === undefined ? "–" : v.toFixed(1))).join(" | ")} | ${Math.min(...known).toFixed(1)}–${Math.max(...known).toFixed(1)} |`,
    );
  }
  console.log(
    `| H stem weight (CSS px) | ${cols
      .map((c) =>
        lines
          .find(
            (l) =>
              l.option === "today" && l.theme === c.theme && l.size === c.size,
          )!
          .h.weight.toFixed(2),
      )
      .join(" | ")} | |`,
  );
  console.log(
    `| Width 12 today (CSS px) | ${cols
      .map((c) =>
        lines
          .find(
            (l) =>
              l.option === "today" && l.theme === c.theme && l.size === c.size,
          )!
          .stems["12"]!.weight.toFixed(2),
      )
      .join(" | ")} | |`,
  );
}
