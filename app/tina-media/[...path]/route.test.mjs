import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { GET } from "./route.ts";

const CLIENT = "11111111-2222-3333-4444-555555555555";
const OTHER = "22222222-2222-3333-4444-555555555555";
const realFetch = globalThis.fetch;
let requested;

const serve = (body, init) => {
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    return new Response(body, init);
  };
};
const call = (...path) => GET(new Request("http://localhost/tina-media"), { params: Promise.resolve({ path }) });

beforeEach(() => {
  requested = [];
  process.env.NEXT_PUBLIC_TINA_CLIENT_ID = CLIENT;
  serve("pixels", { headers: { "content-type": "image/webp" } });
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.NEXT_PUBLIC_TINA_CLIENT_ID;
});

describe("tina-media route", () => {
  it("serves this project's picture as the type it has, locked down", async () => {
    const response = await call(CLIENT, "uploads", "shot one.webp");
    assert.equal(response.status, 200);
    assert.deepEqual(requested, [`https://assets.tina.io/${CLIENT}/uploads/shot%20one.webp`]);
    assert.equal(response.headers.get("content-type"), "image/webp");
    assert.equal(response.headers.get("content-security-policy"), "default-src 'none'; sandbox");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(await response.text(), "pixels");
  });

  it("encodes a character that would end the path inside a segment", async () => {
    await call(CLIENT, "c?d#e");
    assert.deepEqual(requested, [`https://assets.tina.io/${CLIENT}/c%3Fd%23e`]);
  });

  it("accepts an image type in any letter case", async () => {
    serve("pixels", { headers: { "content-type": "Image/WebP" } });
    assert.equal((await call(CLIENT, "x.webp")).status, 200);
  });

  for (const [name, path] of [
    ["another project's client id", [OTHER, "x.webp"]],
    ["the client id further along the path", ["x", CLIENT]],
    ["a dot segment", [CLIENT, ".", "x.webp"]],
    ["a double dot segment", [CLIENT, "..", OTHER, "x.webp"]],
    ["a slash inside a segment, as ..%2F decodes", [CLIENT, `../${OTHER}/x.webp`]],
    ["a backslash inside a segment", [CLIENT, `..\\${OTHER}`, "x.webp"]],
    ["an empty segment", [CLIENT, "", "x.webp"]],
  ]) {
    it(`refuses ${name} without asking the media host`, async () => {
      assert.equal((await call(...path)).status, 404);
      assert.deepEqual(requested, []);
    });
  }

  it("refuses everything while the client id is not set", async () => {
    delete process.env.NEXT_PUBLIC_TINA_CLIENT_ID;
    assert.equal((await call(CLIENT, "x.webp")).status, 404);
    assert.deepEqual(requested, []);
  });

  it("serves only images", async () => {
    serve("<html></html>", { headers: { "content-type": "text/html" } });
    assert.equal((await call(CLIENT, "x.html")).status, 404);
    serve("<Error/>", { headers: { "content-type": "application/xml" } });
    assert.equal((await call(CLIENT, "x.webp")).status, 404);
    serve("x", {});
    assert.equal((await call(CLIENT, "x.webp")).status, 404);
  });

  it("lets go of the body it refuses", async () => {
    let cancelled = false;
    serve(new ReadableStream({ cancel: () => void (cancelled = true) }), { headers: { "content-type": "text/html" } });
    assert.equal((await call(CLIENT, "x.html")).status, 404);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(cancelled, true);
  });

  it("refuses a media host error, even one typed as an image", async () => {
    serve("nope", { status: 403, headers: { "content-type": "image/png" } });
    assert.equal((await call(CLIENT, "x.png")).status, 404);
  });

  it("refuses when the media host cannot be reached", async () => {
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };
    assert.equal((await call(CLIENT, "x.png")).status, 404);
  });
});
