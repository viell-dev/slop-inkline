import path from "node:path";

interface PacketLine {
  label: string;
  set: string;
  symbols: boolean;
}

interface PacketOptions {
  note: string;
  sheets: string;
  readerDir: string;
  enlarged: number;
  sealed: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parsePacketLayout(
  value: unknown,
  source: string,
): PacketLine[] {
  if (!isRecord(value) || !Array.isArray(value.lines))
    throw new Error(`${source} must hold a list of layout lines`);
  const lines: PacketLine[] = [];
  const entries: unknown[] = value.lines;
  for (const line of entries) {
    if (isRecord(line) && line.type === "run") continue;
    if (
      !isRecord(line) ||
      typeof line.label !== "string" ||
      (line.set !== undefined && typeof line.set !== "string") ||
      (line.symbols !== undefined &&
        typeof line.symbols !== "boolean" &&
        !Array.isArray(line.symbols))
    )
      throw new Error(`${source} has an invalid packet layout line`);
    lines.push({
      label: line.label,
      set: line.set ?? line.label,
      symbols: Boolean(line.symbols),
    });
  }
  return lines;
}

export function inferPacketLines(files: readonly string[]): PacketLine[] {
  const labels = files
    .filter((file) => file.endsWith(".png") && file !== "control.png")
    .map((file) => file.slice(0, -4))
    .sort();
  const last = labels.at(-1);
  if (last === undefined) throw new Error("The sheets directory has no sets");
  const lines = labels.map((label) => ({ label, set: label, symbols: true }));
  if (files.includes("control.png")) {
    const label = String.fromCharCode(last.charCodeAt(0) + 1);
    lines.push({ label, set: label, symbols: false });
  }
  return lines;
}

export function planPacket(
  template: string,
  lines: readonly PacketLine[],
  { note, sheets, readerDir, enlarged, sealed }: PacketOptions,
): { copies: { from: string; to: string }[]; brief: string } {
  if (!lines.length) throw new Error("No matching lines in the packet");
  const labels = new Set<string>();
  const displayPath = (file: string) => (sealed ? path.basename(file) : file);
  const notePath = path.resolve(readerDir, "note.png");
  const copies = [{ from: note, to: notePath }];
  const sheetLines = lines.map(({ label, set, symbols }) => {
    if (!/^[A-Z]$/.test(label) || !/^[A-Z]$/.test(set) || labels.has(label))
      throw new Error(
        `Invalid or repeated packet label ${label} for set ${set}`,
      );
    labels.add(label);
    const from = path.join(sheets, symbols ? `${set}.png` : "control.png");
    const to = path.resolve(readerDir, `sheet-${label}.png`);
    copies.push({ from, to });
    return `- Line ${label}: ${displayPath(to)}`;
  });
  const view = sealed
    ? ""
    : enlarged > 1
      ? `The screenshot is enlarged ${String(enlarged)} times. ` +
        `Each pixel is a ${String(enlarged)} by ${String(enlarged)} block. ` +
        "It shows no more detail than the screen did, only bigger, as when a " +
        "person leans closer."
      : "The note is a screenshot at its real size: each pixel of the image is " +
        "a pixel of the screen.";
  const brief = template
    .replace("{NOTE}", displayPath(notePath))
    .replace("{VIEW}", view ? `\n\n${view}` : "")
    .replace("{SHEETS}", sheetLines.join("\n"));
  return { copies, brief };
}
