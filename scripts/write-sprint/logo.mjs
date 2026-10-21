// Logo: puts a logo file or web address into the site's media folder and sets it in Settings.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { compactUrl, fail } from "./common.mjs";
import { requireSite } from "./files.mjs";
import { patchSettings, readSettings } from "./settings.mjs";

const DEFAULT_WIDTH = 80;
// Under public/uploads, the media folder Tina serves images from.
const LOGO_FOLDER = "public/uploads/brand";

async function download(url) {
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    fail(`Could not download ${url}: ${error.cause?.message ?? error.message}.`);
  }
  if (!response.ok) fail(`Could not download ${url}: HTTP ${response.status}.`);
  return Buffer.from(await response.arrayBuffer());
}

function readLocal(path) {
  if (!existsSync(path)) fail(`${path} not found.`);
  try {
    return readFileSync(path);
  } catch (error) {
    fail(`${path} could not be read: ${error.message}`);
  }
}

const EXTENSIONS = { png: [".png"], jpg: [".jpg", ".jpeg"], gif: [".gif"], webp: [".webp"], svg: [".svg"] };
// The site serves the logo from its own origin, beside the Tina admin's sign-in, so an SVG may not run anything.
const ACTIVE_SVG = /<([\w.-]+:)?(script|foreignObject)\b|\son[a-z]+\s*=|javascript:/i;
// Letters have no named reference, so only the colon and the tab and newline a browser skips in a scheme need a name.
const NAMED_REFERENCES = { colon: ":", Tab: "\t", NewLine: "\n" };

// A browser decodes the character references in an attribute value, so jav&#x61;script&colon; is a javascript: link to it.
const decodeReferences = (value) =>
  value.replace(/&(?:#(\d+);?|#[xX]([\da-fA-F]+);?|(colon|Tab|NewLine);)/g, (_, decimal, hex, name) => {
    const code = decimal ? Number(decimal) : hex ? parseInt(hex, 16) : null;
    return code === null ? NAMED_REFERENCES[name] : code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

function holdsScript(svg) {
  const values = [...svg.matchAll(/=\s*(?:"([^"]*)"|'([^']*)')/g)].map((match) => match[1] ?? match[2]);
  return ACTIVE_SVG.test(svg) || values.some((value) => /javascript:/i.test(compactUrl(decodeReferences(value))));
}

// What the bytes are, whatever the name or the server says, so a sign-in page saved from a share link is refused.
function imageType(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (/^GIF8[79]a/.test(bytes.toString("latin1", 0, 6))) return "gif";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "webp";
  const start = bytes.toString("utf8").replace(/^\uFEFF/, "").replace(/^(\s+|<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)*/i, "");
  return /^<svg\b/i.test(start) ? "svg" : null;
}

// Copy for Email redraws an SVG logo as a PNG, which needs a pixel width and height. Takes them from the viewBox when the tag has none.
function sizedSvg(bytes, source) {
  const svg = bytes.toString("utf8");
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? fail(`${source} has no <svg> tag.`);
  const size = (attr) => new RegExp(`\\s${attr}\\s*=\\s*["']\\s*([\\d.]+)(px)?\\s*["']`, "i").exec(tag)?.[1];
  if (size("width") && size("height")) return { bytes, size: null };
  const box = /viewBox\s*=\s*["']\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
  const [width, height] = [Number(box?.[1]), Number(box?.[2])];
  if (!(width > 0 && height > 0)) fail(`${source} has no pixel width and height and no viewBox. Add width and height to its <svg> tag.`);
  const sized = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, "").replace(/<svg\b/i, `<svg width="${width}" height="${height}"`);
  return { bytes: Buffer.from(svg.replace(tag, () => sized)), size: { width, height } };
}

// `file` is a path (relative to the site root) or an http(s) address. `width` is a whole number of pixels, else Settings' logoWidth, else 80.
export async function setLogo(root, { file, width }) {
  requireSite(root);
  const remote = /^https?:\/\//i.test(file);
  if (remote && !URL.canParse(file)) fail(`${file} is not a valid web address.`);
  const source = remote ? file : resolve(root, file);
  const given = basename(remote ? new URL(source).pathname : source).replace(/[^\w.-]+/g, "-") || "logo";
  let bytes = remote ? await download(source) : readLocal(source);
  const type = imageType(bytes) ?? fail(`${source} is not a PNG, JPEG, GIF, WebP or SVG image.`);
  // The extension follows the bytes, so the site serves the file as the image it is.
  const extension = extname(given).toLowerCase();
  const name = EXTENSIONS[type].includes(extension) ? given : `${given.slice(0, given.length - extension.length) || "logo"}.${type}`;
  let svgSize = null;
  if (type === "svg") {
    if (holdsScript(bytes.toString("utf8"))) fail(`${source} holds script (a <script> or <foreignObject> element, an on... attribute or a javascript: link). Save the logo without it.`);
    const sized = sizedSvg(bytes, source);
    bytes = sized.bytes;
    svgSize = sized.size;
  }

  // Settings is read before the file is written, so a Settings file that cannot be read leaves no stray logo behind.
  const held = readSettings(root).logoWidth;
  const logoWidth = width ?? (typeof held === "number" ? held : DEFAULT_WIDTH);
  const target = `${LOGO_FOLDER}/${name}`;
  mkdirSync(dirname(join(root, target)), { recursive: true });
  writeFileSync(join(root, target), bytes);
  const logo = `/uploads/brand/${name}`;
  const settings = patchSettings(root, { logo, logoWidth });
  const lines = [
    `${remote ? "Downloaded" : "Copied"} ${source} to ${target}.`,
    ...(svgSize ? [`Set width="${svgSize.width}" height="${svgSize.height}" on the copied SVG, from its viewBox.`] : []),
    ...settings.lines,
  ];
  return { source, file: target, logo, logoWidth, svgSize, lines };
}
