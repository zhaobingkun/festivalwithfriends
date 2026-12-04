export type PosterInfo = { title: string; nickname: string; festival?: string; url: string };

function xmlText(value: string) {
  const clean = Array.from(value).filter((character) => {
    const code = character.codePointAt(0)!;
    return code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd) || code >= 0x10000;
  }).join("");
  return clean.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function titleLines(title: string) {
  const lines: string[] = [];
  let current = "";
  for (const character of title.replace(/\s+/g, " ")) {
    if (Array.from(current).length >= 22) {
      const space = current.lastIndexOf(" ");
      if (space >= 11) {
        lines.push(current.slice(0, space));
        current = current.slice(space + 1);
      } else {
        lines.push(current);
        current = "";
      }
    }
    current += character;
  }
  lines.push(current);
  return lines;
}

function text(value: string, y: number, size: number, color: string, family = "system-ui, sans-serif") {
  const length = Array.from(value).length;
  const fit = length * size > 860 ? ' textLength="860" lengthAdjust="spacingAndGlyphs"' : "";
  return `<text x="540" y="${y}" text-anchor="middle" font-family="${family}" font-size="${size}" fill="${color}"${fit}>${xmlText(value)}</text>`;
}

export function invitationSvg({ title, nickname, festival, url }: PosterInfo) {
  const headline = titleLines(title);
  const headlineStart = 522 - (headline.length - 1) * 44;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" role="img">
  <title>${xmlText(title)}</title>
  <desc>Invitation to leave a wish for ${xmlText(nickname)}. Calendar link: ${xmlText(url)}</desc>
  <rect width="1080" height="1350" fill="#101831"/>
  <rect x="46" y="46" width="988" height="1258" rx="28" fill="none" stroke="#efc985" stroke-width="2"/>
  <rect x="66" y="66" width="948" height="1218" rx="22" fill="none" stroke="#6e5972"/>
  <g fill="none" stroke="#efc985">
    <ellipse cx="540" cy="247" rx="103" ry="54" transform="rotate(-18 540 247)"/>
    <ellipse cx="540" cy="247" rx="88" ry="82" opacity=".45"/>
  </g>
  <path fill="#efc985" d="M540 179 554 233 608 247 554 261 540 315 526 261 472 247 526 233Z"/>
  ${text(festival ?? "Festival With Friends", 381, 31, "#efc985")}
  ${headline.map((line, index) => text(line, headlineStart + index * 88, 76, "#f9f1e1", "Georgia, serif")).join("\n  ")}
  ${text(`From ${nickname}`, 778, 31, "#e3cbd0")}
  <path d="M174 871H906" stroke="#7d6657" stroke-dasharray="4 14" stroke-width="2"/>
  ${text("Choose a day. Leave a wish.", 973, 42, "#f9f1e1", "Georgia, serif")}
  ${text(url, 1065, 25, "#efc985")}
  ${text("Festival With Friends", 1192, 26, "#b5bed6")}
</svg>`;
}
