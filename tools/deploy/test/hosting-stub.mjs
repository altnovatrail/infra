// A stand-in for Hosting's REST API on this machine, for the tests of the releases on Hosting,
// tools/deploy/app.mjs and tools/deploy/widgets.mjs: no network, no cloud. Each test file that
// imports it has it started before its tests and closed after them.

import crypto from "node:crypto";
import http from "node:http";
import { after, before } from "node:test";
import zlib from "node:zlib";

const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

// The stand-in for Hosting's API: the live channel's release, the versions made, every call in
// order, the files uploaded by their hash. `known` are the hashes Hosting holds already and does
// not ask for; `fail` makes a call of that method and path answer 403.
let server;
let base;
export const hosting = { reset() {
  Object.assign(this, { site: "novatrail-test-0", calls: [], live: {}, versions: {}, uploads: {}, known: new Set(), fail: null, released: null });
} };
hosting.reset();

before(async () => {
  server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const url = new URL(req.url, base);
      const call = `${req.method} ${url.pathname}${url.search}`;
      hosting.calls.push(call);
      const answer = (status, json) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(json === undefined ? "" : JSON.stringify(json));
      };
      if (req.headers.authorization !== "Bearer synthetic-token") return answer(401, { error: "no token" });
      if (hosting.fail && call.startsWith(hosting.fail)) return answer(403, { error: { message: "denied" } });
      let m;
      if (req.method === "GET" && url.pathname === `/v1beta1/sites/${hosting.site}/channels/live`) return answer(200, { name: `sites/${hosting.site}/channels/live`, ...hosting.live });
      if (req.method === "POST" && url.pathname === `/v1beta1/sites/${hosting.site}/versions`) {
        const name = `sites/${hosting.site}/versions/v${Object.keys(hosting.versions).length + 1}`;
        hosting.versions[name] = { ...JSON.parse(body), files: {}, status: "CREATED" };
        return answer(200, { name, status: "CREATED" });
      }
      if (req.method === "POST" && (m = url.pathname.match(/^\/v1beta1\/(sites\/[a-z0-9-]+\/versions\/v\d+):populateFiles$/))) {
        const version = hosting.versions[m[1]];
        const { files } = JSON.parse(body);
        Object.assign(version.files, files);
        return answer(200, { uploadRequiredHashes: [...new Set(Object.values(files))].filter((h) => !hosting.known.has(h) && !hosting.uploads[h]), uploadUrl: `${base}/upload/${m[1]}` });
      }
      if (req.method === "POST" && (m = url.pathname.match(/^\/upload\/sites\/[a-z0-9-]+\/versions\/v\d+\/([0-9a-f]{64})$/))) {
        if (req.headers["content-type"] !== "application/octet-stream" || hash(body) !== m[1]) return answer(400, { error: "not the file of that hash" });
        hosting.uploads[m[1]] = body;
        return answer(200);
      }
      if (req.method === "PATCH" && (m = url.pathname.match(/^\/v1beta1\/(sites\/[a-z0-9-]+\/versions\/v\d+)$/)) && url.searchParams.get("update_mask") === "status") {
        const version = hosting.versions[m[1]];
        const missing = Object.values(version.files).filter((h) => !hosting.known.has(h) && !hosting.uploads[h]);
        if (missing.length) return answer(400, { error: "files not uploaded" });
        version.status = JSON.parse(body).status;
        return answer(200, { name: m[1], status: version.status });
      }
      if (req.method === "POST" && url.pathname === `/v1beta1/sites/${hosting.site}/releases`) {
        const versionName = url.searchParams.get("versionName");
        if (hosting.versions[versionName]?.status !== "FINALIZED") return answer(400, { error: "not finalized" });
        hosting.released = { versionName, message: JSON.parse(body).message };
        return answer(200, { name: `sites/${hosting.site}/releases/r1`, ...hosting.released });
      }
      answer(404, { error: `stub: no ${call}` });
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

// Where the stand-in answers, as a release takes Hosting's API, once it has started.
export const hostingApi = () => `${base}/v1beta1`;

// The files of the version released, by path, unzipped.
export function releasedFiles() {
  const version = hosting.versions[hosting.released.versionName];
  return Object.fromEntries(Object.entries(version.files).map(([where, h]) => [where, zlib.gunzipSync(hosting.uploads[h])]));
}
