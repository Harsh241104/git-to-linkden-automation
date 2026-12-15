const http = require("http");
const { Resvg } = require("@resvg/resvg-js");

const PORT = process.env.PORT || 3000;
const DEFAULT_AUTHOR = process.env.AUTHOR_NAME || "Developer";
const DEFAULT_HANDLE = process.env.AUTHOR_HANDLE || "@dev";
const DEFAULT_TAGLINE =
  process.env.PORTFOLIO_TAGLINE || "Building in Public | Open to Freelance";

function escapeXml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text, maxChars = 58, maxLines = 3) {
  const words = String(text || "").trim().split(/\s+/);
  const lines = [];
  let current = "";

  for (const word of words) {
    if ((current + " " + word).trim().length <= maxChars) {
      current = (current + " " + word).trim();
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, maxChars - 3) + "...";
  }
  return lines;
}

function buildSvg({
  repoName = "Project",
  version = "v1.0.0",
  badgeLabel = "RELEASE",
  description = "Automated release showcase.",
  tags = [],
  author = DEFAULT_AUTHOR,
  handle = DEFAULT_HANDLE,
  tagline = DEFAULT_TAGLINE,
}) {
  const descLines = wrapText(description, 56, 3);
  const safeTags = (Array.isArray(tags) ? tags : [])
    .slice(0, 5)
    .map((t) => String(t).trim())
    .filter(Boolean);

  let badgeX = 72;
  const badgesSvg = safeTags
    .map((tag) => {
      const width = Math.max(84, tag.length * 13 + 32);
      const svg = `
        <g transform="translate(${badgeX}, 430)">
          <rect width="${width}" height="40" rx="20" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
          <text x="${width / 2}" y="26" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="600" fill="#38bdf8">${escapeXml(tag)}</text>
        </g>`;
      badgeX += width + 14;
      return svg;
    })
    .join("");

  const descSvg = descLines
    .map(
      (line, idx) =>
        `<text x="72" y="${285 + idx * 38}" font-family="DejaVu Sans, Arial, sans-serif" font-size="26" fill="#cbd5e1">${escapeXml(line)}</text>`
    )
    .join("");
  const cleanBranding = (value) =>
    /^(your name|developer|@yourhandle|@dev)$/i.test(String(value || "").trim())
      ? ""
      : String(value || "").trim();
  const authorName = cleanBranding(author);
  const authorHandle = cleanBranding(handle);
  const authorLabel = authorName
    ? `${escapeXml(authorName)}${authorHandle ? ` <tspan fill="#64748b" font-weight="400">(${escapeXml(authorHandle)})</tspan>` : ""}`
    : escapeXml(authorHandle);
  const authorSvg = authorLabel
    ? `<text x="72" y="572" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" font-weight="700" fill="#f8fafc">${authorLabel}</text>`
    : "";

  return `
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#020617"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#818cf8"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="0" y="0" width="1200" height="8" fill="url(#accent)"/>
  <circle cx="1080" cy="110" r="180" fill="#38bdf8" opacity="0.06"/>
  <circle cx="150" cy="560" r="220" fill="#818cf8" opacity="0.05"/>

  <!-- Project or release label -->
  <rect x="72" y="68" width="210" height="40" rx="20" fill="#0ea5e9" opacity="0.18"/>
  <text x="177" y="94" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="700" fill="#38bdf8">${escapeXml(badgeLabel)} ${escapeXml(version)}</text>

  <!-- Repo Title -->
  <text x="72" y="198" font-family="DejaVu Sans, Arial, sans-serif" font-size="56" font-weight="800" fill="#f8fafc">${escapeXml(repoName)}</text>

  <!-- Description -->
  ${descSvg}

  <!-- Tech Stack Badges -->
  ${badgesSvg}

  <!-- Footer Divider -->
  <line x1="72" y1="525" x2="1128" y2="525" stroke="#1e293b" stroke-width="2"/>

  <!-- Author & CTA -->
  ${authorSvg}
  <text x="1128" y="572" text-anchor="end" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" font-weight="600" fill="#38bdf8">${escapeXml(tagline)}</text>
</svg>`;
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ status: "ok" }));
  }

  if (req.method === "POST" && req.url === "/render") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      try {
        const payload = body ? JSON.parse(body) : {};
        const svg = buildSvg(payload);
        const resvg = new Resvg(svg, {
          fitTo: { mode: "width", value: 1200 },
        });
        const pngBuffer = resvg.render().asPng();

        res.writeHead(200, {
          "Content-Type": "image/png",
          "Content-Length": pngBuffer.length,
        });
        res.end(pngBuffer);
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(PORT, () => {
  console.log(`Card generator listening on port ${PORT}`);
});
