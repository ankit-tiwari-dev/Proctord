import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { ProctordBackendServer } from "../../src/app.ts";

/** Raw GET, so the path reaches the server exactly as written (fetch would clean it up first). */
function get(
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; headers: Record<string, unknown>; body: string; raw: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method: "GET", headers }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (c: Buffer) => parts.push(c));
      res.on("end", () => {
        const raw = Buffer.concat(parts);
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: raw.toString(), raw });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

const INLINE = "self.__next_f=self.__next_f||[]";
const BIG_SCRIPT = "export const rows = [" + Array.from({ length: 2000 }, (_, i) => i).join(",") + "];\n";

function exportDir() {
  const dir = mkdtempSync(join(tmpdir(), "proctord-out-"));
  mkdirSync(join(dir, "_next"));
  writeFileSync(
    join(dir, "index.html"),
    `<!DOCTYPE html><html><head><script src="/_next/app.js"></script></head><body><main>${"<p>Loading the dashboard</p>".repeat(60)}</main><script>${INLINE}</script></body></html>`,
  );
  writeFileSync(join(dir, "_next", "app.js"), "console.log(1)");
  mkdirSync(join(dir, "_next", "static", "media"), { recursive: true });
  writeFileSync(join(dir, "_next", "static", "media", "font.0a1b2c.woff2"), "wOF2".repeat(1000));
  mkdirSync(join(dir, "_next", "static", "chunks"));
  writeFileSync(join(dir, "_next", "static", "chunks", "big.0a1b2c.js"), BIG_SCRIPT);
  return dir;
}

async function withServer(fn: (port: number) => Promise<void>) {
  const staticRoot = exportDir();
  const server = new ProctordBackendServer({ port: 0, staticRoot });
  const { port } = await server.start();
  try {
    await fn(port);
  } finally {
    await server.stop();
    rmSync(staticRoot, { recursive: true, force: true });
  }
}

test("regression: a malformed percent-escape gets 400 and the backend keeps running", async () => {
  await withServer(async (port) => {
    assert.equal((await get(port, "/%")).status, 400);
    assert.equal((await get(port, "/_next/%E0%A4%A")).status, 400);
    assert.equal((await get(port, "/api/health")).status, 200);
  });
});

test("an encoded ../ cannot read files outside the dashboard export", async () => {
  await withServer(async (port) => {
    for (const path of ["/..%2f..%2fpackage.json", "/%2e%2e/%2e%2e/package.json", "/..%5c..%5cpackage.json"]) {
      const res = await get(port, path);
      assert.equal(res.status, 404, path);
      assert.equal(res.body.includes('"workspaces"'), false, path);
    }
  });
});

test("the dashboard page is served with a policy that only runs its own scripts", async () => {
  await withServer(async (port) => {
    const page = await get(port, "/");
    assert.equal(page.status, 200);
    const csp = String(page.headers["content-security-policy"]);
    const hash = createHash("sha256").update(INLINE).digest("base64");
    assert.match(csp, /default-src 'self'/);
    assert.ok(csp.includes(`'sha256-${hash}'`), csp);
    assert.equal(/script-src[^;]*'unsafe-inline'/.test(csp), false, csp);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(page.headers["x-content-type-options"], "nosniff");
    const script = await get(port, "/_next/app.js");
    assert.equal(script.status, 200);
    assert.match(String(script.headers["content-type"]), /javascript/);
  });
});

test("regression: the page's policy names no host other than this backend", async () => {
  await withServer(async (port) => {
    const csp = String((await get(port, "/")).headers["content-security-policy"]);
    assert.equal(/https?:\/\//.test(csp), false, csp);
    assert.match(csp, /style-src 'self' 'unsafe-inline'(;|$)/);
    assert.match(csp, /font-src 'self'(;|$)/);
  });
});

test("regression: hashed build files are cached for a year and everything else is revalidated", async () => {
  await withServer(async (port) => {
    const font = await get(port, "/_next/static/media/font.0a1b2c.woff2");
    assert.equal(font.status, 200);
    assert.equal(font.headers["cache-control"], "public, max-age=31536000, immutable");
    for (const path of ["/", "/_next/app.js", "/_next/static/%2e%2e/app.js"]) {
      const res = await get(port, path);
      assert.equal(res.status, 200, path);
      assert.equal(res.headers["cache-control"], "no-cache", path);
    }
  });
});

test("inline scripts are found exactly as written, and scripts with a src are skipped", async () => {
  const { inlineScripts } = await import("../../src/services/static-files.ts");
  const html = `<SCRIPT>a()</SCRIPT><script src="/x.js"></script><script type="application/json" id="d">{"k":1}</script ><script async src=/y.js></script><script>b()`;
  assert.deepEqual(inlineScripts(html), ["a()", '{"k":1}']);
});

test("regression: build files are sent gzip-compressed to a browser that accepts gzip", async () => {
  await withServer(async (port) => {
    for (const path of ["/_next/static/chunks/big.0a1b2c.js", "/"]) {
      const res = await get(port, path, { "Accept-Encoding": "gzip, deflate, br" });
      assert.equal(res.status, 200, path);
      assert.equal(res.headers["content-encoding"], "gzip", path);
      assert.match(String(res.headers.vary), /Accept-Encoding/, path);
      assert.equal(String(res.headers["content-length"]), String(res.raw.length), path);
    }
    const script = await get(port, "/_next/static/chunks/big.0a1b2c.js", { "Accept-Encoding": "gzip" });
    assert.equal(gunzipSync(script.raw).toString(), BIG_SCRIPT);
    assert.ok(script.raw.length < BIG_SCRIPT.length / 2, `${script.raw.length} bytes`);
    const page = await get(port, "/", { "Accept-Encoding": "gzip" });
    assert.ok(String(page.headers["content-security-policy"]).includes("default-src 'self'"));
  });
});

test("a browser that does not accept gzip, or refuses it, gets the file as it is", async () => {
  await withServer(async (port) => {
    const variants: Record<string, string>[] = [
      {},
      { "Accept-Encoding": "gzip;q=0, br" },
      { "Accept-Encoding": "identity" },
    ];
    for (const headers of variants) {
      const res = await get(port, "/_next/static/chunks/big.0a1b2c.js", headers);
      assert.equal(res.headers["content-encoding"], undefined, JSON.stringify(headers));
      assert.equal(res.body, BIG_SCRIPT, JSON.stringify(headers));
      assert.match(String(res.headers.vary), /Accept-Encoding/, JSON.stringify(headers));
    }
  });
});

test("fonts, images and small files are never recompressed", async () => {
  await withServer(async (port) => {
    for (const path of ["/_next/static/media/font.0a1b2c.woff2", "/_next/app.js"]) {
      const res = await get(port, path, { "Accept-Encoding": "gzip" });
      assert.equal(res.status, 200, path);
      assert.equal(res.headers["content-encoding"], undefined, path);
    }
  });
});

test("Accept-Encoding is read by token and quality, not by substring", async () => {
  const { acceptsGzip } = await import("../../src/services/static-files.ts");
  assert.equal(acceptsGzip("gzip"), true);
  assert.equal(acceptsGzip("deflate, GZIP;q=0.5"), true);
  assert.equal(acceptsGzip("*"), true);
  assert.equal(acceptsGzip("gzip;q=0"), false);
  assert.equal(acceptsGzip("gzip;q=0.000, *"), false);
  assert.equal(acceptsGzip("x-gzip-fake, br"), false);
  assert.equal(acceptsGzip(undefined), false);
});
