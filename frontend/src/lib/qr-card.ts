import qrcode from "qrcode-generator";

const WIDTH = 1000;
const QUIET_ZONE = 4; // modules, the minimum the QR standard asks for
const URL_LINE = 52;
const TITLE_LINE = 34;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrap(value: string, length: number): string[] {
  const lines = [""];
  for (const word of value.trim().split(/\s+/)) {
    // A word longer than a line (a URL) is cut into line-sized pieces.
    for (const piece of word.match(new RegExp(`.{1,${length}}`, "gu")) ?? []) {
      const last = lines[lines.length - 1];
      if (!last) lines[lines.length - 1] = piece;
      else if (last.length + piece.length + 1 <= length) lines[lines.length - 1] = `${last} ${piece}`;
      else lines.push(piece);
    }
  }
  return lines;
}

/**
 * A printable card: a QR code holding only `url`, black on white, followed by
 * the event title and the address in readable form. Generated in the browser.
 */
export function qrCardSvg(url: string, title: string): { svg: string; width: number; height: number } {
  const code = qrcode(0, "M");
  code.addData(url);
  code.make();

  const modules = code.getModuleCount();
  const size = WIDTH / (modules + QUIET_ZONE * 2);
  let path = "";
  for (let row = 0; row < modules; row += 1) {
    for (let column = 0; column < modules; column += 1) {
      if (code.isDark(row, column)) {
        path += `M${(column + QUIET_ZONE) * size} ${(row + QUIET_ZONE) * size}h${size}v${size}h${-size}z`;
      }
    }
  }

  let y = WIDTH;
  const text = (lines: string[], fontSize: number, weight = 400) =>
    lines
      .map((line) => {
        y += fontSize * 1.35;
        return `<text x="${WIDTH / 2}" y="${y}" font-size="${fontSize}" font-weight="${weight}">${escapeXml(line)}</text>`;
      })
      .join("");

  const heading = text(wrap(title, TITLE_LINE), 48, 700);
  y += 16;
  const address = text(wrap(url.replace(/^https?:\/\//, ""), URL_LINE), 34);
  y += 24;
  const note = text(
    ["Pagina oficială a evenimentului CȘE CNEAB.", "Dacă adresa se schimbă, codul nu mai funcționează."],
    28,
  );
  const height = Math.ceil(y + 48);

  return {
    width: WIDTH,
    height,
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">` +
      `<rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#000" shape-rendering="crispEdges"/>` +
      `<g fill="#000" font-family="Arial, sans-serif" text-anchor="middle">${heading}${address}${note}</g></svg>`,
  };
}
