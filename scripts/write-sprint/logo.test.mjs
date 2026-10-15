// Tests of `write-sprint.mjs logo`: a local file, an SVG that needs a size, and a web address served from this process.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { cleanUp, makeSite, readSite, run, scratch, snapshot } from "./helpers.mjs";
import { setLogo } from "./logo.mjs";

after(cleanUp);

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const SETTINGS = "content/settings/settings.json";
const BRAND = "public/uploads/brand";
const VIEWBOX_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect width="120" height="40"/></svg>';

// A file outside the site, so a copy into public/uploads/brand is plainly a copy.
function source(name, bytes) {
  const path = join(scratch(), name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
  return path;
}

const brandFile = (site, name) => join(site, BRAND, name);
const noLogoWritten = (site) => assert.equal(existsSync(join(site, "public")), false, "nothing should be copied into the site");

describe("logo, from a local file", () => {
  it("copies the file into public/uploads/brand and sets logo and logoWidth", async () => {
    const site = makeSite();
    const file = source("team-logo.png", PNG);
    const report = await setLogo(site, { file });
    assert.deepEqual(Object.keys(report), ["source", "file", "logo", "logoWidth", "svgSize", "lines"]);
    assert.deepEqual([report.source, report.file, report.logo, report.logoWidth, report.svgSize], [file, `${BRAND}/team-logo.png`, "/uploads/brand/team-logo.png", 80, null]);
    assert.deepEqual(report.lines, [`Copied ${file} to ${BRAND}/team-logo.png.`, 'Set logo to "/uploads/brand/team-logo.png".', "Set logoWidth to 80."]);
    assert.deepEqual(readFileSync(brandFile(site, "team-logo.png")), PNG);
    const settings = readSite(site, SETTINGS);
    assert.deepEqual([settings.logo, settings.logoWidth, settings.teamName], ["/uploads/brand/team-logo.png", 80, "Example Team"]);
  });

  it("uses --width, else the logoWidth Settings hold, else 80", async () => {
    const site = makeSite();
    const file = source("logo.png", PNG);
    assert.equal((await setLogo(site, { file, width: 120 })).logoWidth, 120);
    assert.equal(readSite(site, SETTINGS).logoWidth, 120);
    assert.equal((await setLogo(site, { file })).logoWidth, 120);
    const settings = readSite(site, SETTINGS);
    delete settings.logoWidth;
    writeFileSync(join(site, SETTINGS), JSON.stringify(settings));
    assert.equal((await setLogo(site, { file })).logoWidth, 80);
    writeFileSync(join(site, SETTINGS), JSON.stringify({ ...settings, logoWidth: "big" }));
    assert.equal((await setLogo(site, { file })).logoWidth, 80);
  });

  it("makes the name safe for a URL", async () => {
    const site = makeSite();
    const report = await setLogo(site, { file: source("My Logo (final).png", PNG) });
    assert.equal(report.logo, "/uploads/brand/My-Logo-final-.png");
    assert.ok(existsSync(brandFile(site, "My-Logo-final-.png")));
  });

  it("reads a relative path from the site root", async () => {
    const site = makeSite();
    mkdirSync(join(site, "assets"));
    writeFileSync(join(site, "assets/mark.png"), PNG);
    const report = await setLogo(site, { file: "assets/mark.png" });
    assert.equal(report.file, `${BRAND}/mark.png`);
    assert.deepEqual(readFileSync(brandFile(site, "mark.png")), PNG);
  });

  it("copies a logo that is already in public/uploads/brand onto itself", async () => {
    const site = makeSite();
    mkdirSync(join(site, BRAND), { recursive: true });
    writeFileSync(brandFile(site, "logo.png"), PNG);
    await setLogo(site, { file: `${BRAND}/logo.png` });
    assert.deepEqual(readFileSync(brandFile(site, "logo.png")), PNG);
  });

  it("refuses a file that is not there, and a folder that is not a site", async () => {
    const site = makeSite();
    await assert.rejects(setLogo(site, { file: "nowhere.png" }), /nowhere\.png not found\./);
    await assert.rejects(setLogo(scratch(), { file: source("logo.png", PNG) }), /is not a sprint review site/);
    noLogoWritten(site);
  });

  it("leaves no logo behind when the Settings file cannot be read", async () => {
    const site = makeSite();
    writeFileSync(join(site, SETTINGS), "{ nope");
    await assert.rejects(setLogo(site, { file: source("logo.png", PNG) }), /settings\.json is not valid JSON/);
    noLogoWritten(site);
  });
});

describe("logo, an SVG", () => {
  const set = async (svg, name = "mark.svg") => {
    const site = makeSite();
    const report = await setLogo(site, { file: source(name, svg) });
    return { site, report, copied: readFileSync(brandFile(site, name), "utf8") };
  };

  it("gets its pixel width and height from the viewBox when it has none", async () => {
    const { report, copied } = await set(VIEWBOX_SVG);
    assert.deepEqual(report.svgSize, { width: 120, height: 40 });
    assert.equal(copied, '<svg width="120" height="40" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect width="120" height="40"/></svg>');
    assert.ok(report.lines.includes('Set width="120" height="40" on the copied SVG, from its viewBox.'));
    assert.deepEqual(report.lines.slice(-2), ['Set logo to "/uploads/brand/mark.svg".', "Set logoWidth to 80."]);
  });

  it("swaps a width and height that are not in pixels for the viewBox's", async () => {
    const { report, copied } = await set('<svg width="100%" height="auto" viewBox="0 0 200.5 50"><path d="M0 0"/></svg>');
    assert.deepEqual(report.svgSize, { width: 200.5, height: 50 });
    assert.equal(copied, '<svg width="200.5" height="50" viewBox="0 0 200.5 50"><path d="M0 0"/></svg>');
  });

  it("is copied as it is when it has a pixel width and height", async () => {
    const svg = '<svg width="64px" height="32" viewBox="0 0 10 10"><path d="M0 0"/></svg>';
    const { report, copied } = await set(svg);
    assert.equal(report.svgSize, null);
    assert.equal(copied, svg);
    assert.ok(!report.lines.some((line) => line.includes("viewBox")));
  });

  it("is refused with nothing copied when it has no size and no viewBox", async () => {
    const site = makeSite();
    const before = snapshot(site);
    await assert.rejects(setLogo(site, { file: source("flat.svg", '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>') }), /has no pixel width and height and no viewBox\. Add width and height to its <svg> tag\./);
    assert.deepEqual(snapshot(site), before);
    noLogoWritten(site);
  });

  it("is refused when it has no <svg> tag", async () => {
    const site = makeSite();
    await assert.rejects(setLogo(site, { file: source("not.svg", "<html></html>") }), /has no <svg> tag\./);
    noLogoWritten(site);
  });
});

describe("logo, from a web address", () => {
  let server;
  const serve = async (handle) => {
    server = createServer(handle);
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    return `http://127.0.0.1:${server.address().port}`;
  };
  const stop = () => new Promise((done) => (server ? server.close(done) : done()));
  after(stop);

  it("downloads it with the name from the address, and sets it", async () => {
    const base = await serve((request, response) => {
      if (request.url === "/brand/team-logo.svg?v=2") {
        response.writeHead(200, { "content-type": "image/svg+xml" }).end(VIEWBOX_SVG);
      } else if (request.url === "/logo.png") {
        response.writeHead(200, { "content-type": "image/png" }).end(PNG);
      } else {
        response.writeHead(404).end();
      }
    });
    const site = makeSite();
    const png = await setLogo(site, { file: `${base}/logo.png`, width: 90 });
    assert.deepEqual([png.source, png.file, png.logoWidth], [`${base}/logo.png`, `${BRAND}/logo.png`, 90]);
    assert.equal(png.lines[0], `Downloaded ${base}/logo.png to ${BRAND}/logo.png.`);
    assert.deepEqual(readFileSync(brandFile(site, "logo.png")), PNG);
    const svg = await setLogo(site, { file: `${base}/brand/team-logo.svg?v=2` });
    assert.equal(svg.logo, "/uploads/brand/team-logo.svg");
    assert.deepEqual(svg.svgSize, { width: 120, height: 40 });
    assert.match(readFileSync(brandFile(site, "team-logo.svg"), "utf8"), /^<svg width="120" height="40" /);
    assert.equal(readSite(site, SETTINGS).logo, "/uploads/brand/team-logo.svg");
    await stop();
  });

  it("names the HTTP status when the download fails, and copies nothing", async () => {
    const base = await serve((request, response) => response.writeHead(404).end());
    const site = makeSite();
    const before = snapshot(site);
    await assert.rejects(setLogo(site, { file: `${base}/gone.png` }), /Could not download http:\/\/127\.0\.0\.1:\d+\/gone\.png: HTTP 404\./);
    assert.deepEqual(snapshot(site), before);
    noLogoWritten(site);
    await stop();
  });

  it("calls an address with no file name logo", async () => {
    const base = await serve((request, response) => response.writeHead(200).end(PNG));
    const site = makeSite();
    assert.equal((await setLogo(site, { file: `${base}/` })).logo, "/uploads/brand/logo");
    await stop();
  });

  it("says so when nothing answers", async () => {
    const base = await serve((request, response) => response.end());
    await stop();
    const site = makeSite();
    await assert.rejects(setLogo(site, { file: `${base}/logo.png` }), /Could not download .*logo\.png: /);
    noLogoWritten(site);
  });

  it("refuses an address that is not valid", async () => {
    await assert.rejects(setLogo(makeSite(), { file: "http://" }), /http:\/\/ is not a valid web address\./);
  });
});

describe("logo on the command line", () => {
  it("reads a relative --file from the folder it is run in, and prints the lines", () => {
    const site = makeSite();
    writeFileSync(join(site, "mark.png"), PNG);
    const result = run(site, ["logo", "--file", "mark.png", "--width", "64"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.lines.slice(1), ['Set logo to "/uploads/brand/mark.png".', "Set logoWidth to 64."]);
    assert.match(result.lines[0], /^Copied .*mark\.png to public\/uploads\/brand\/mark\.png\.$/);
    assert.deepEqual(readFileSync(brandFile(site, "mark.png")), PNG);
  });

  it("prints the data and the same lines with --json", () => {
    const site = makeSite();
    writeFileSync(join(site, "mark.svg"), VIEWBOX_SVG);
    const plain = run(site, ["logo", "--file", "mark.svg"]);
    const report = JSON.parse(run(site, ["logo", "--file", "mark.svg", "--json"]).stdout);
    assert.deepEqual(Object.keys(report), ["source", "file", "logo", "logoWidth", "svgSize", "lines"]);
    assert.deepEqual(report.svgSize, { width: 120, height: 40 });
    assert.deepEqual(report.lines, plain.lines);
  });

  it("needs --file, and a width that is a whole number, before it copies anything", () => {
    const site = makeSite();
    writeFileSync(join(site, "mark.png"), PNG);
    assert.match(run(site, ["logo"]).stderr, /^ERROR: --file is required\./);
    for (const width of ["0", "wide", "1.5"]) {
      const result = run(site, ["logo", "--file", "mark.png", "--width", width]);
      assert.equal(result.status, 1, width);
      assert.match(result.stderr, /^ERROR: --width must be a whole number of 1 or more/);
    }
    noLogoWritten(site);
  });

  it("fails with ERROR on stderr for a file that is not there", () => {
    const result = run(makeSite(), ["logo", "--file", "nowhere.png"]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /^ERROR: .*nowhere\.png not found\./);
  });
});
