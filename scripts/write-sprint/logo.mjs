// Logo: puts a logo file or web address into the site's media folder and sets it in Settings.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fail } from "./common.mjs";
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
  const name = basename(remote ? new URL(source).pathname : source).replace(/[^\w.-]+/g, "-") || "logo";
  let bytes = remote ? await download(source) : readLocal(source);
  let svgSize = null;
  if (/\.svg$/i.test(name)) {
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
