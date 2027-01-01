// tools/deploy/ios-mac.mjs and ios-rehearsal.mjs against stand-ins for macOS' programs, on a
// synthetic project whose archive.sh writes the app Xcode would: no Mac, no network. The
// certificate, its key and the profile are the rehearsal's own, made by openssl for each test. Run
// by `just deploy-ios-test`.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, plistOf, ready, SECRETS, sign } from "../ios-mac.mjs";
import { rehearse, throwaway } from "../ios-rehearsal.mjs";
import { Refusal } from "../testflight.mjs";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "ios-mac.mjs");
const made = [];
after(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});
const folder = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ios-mac-test-"));
  made.push(dir);
  return dir;
};

// macOS' four programs, as one script that goes by the name it is called by. What it is asked it
// writes into calls.jsonl of its folder; the file `fail` there, a word of the arguments, makes the
// call that has the word fail, with the certificate's holder in what it says.
const STAND_IN = `
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const state = path.dirname(process.argv[1]);
const [name, args] = [path.basename(process.argv[1]), process.argv.slice(2)];
const at = (file) => path.join(state, file);
fs.appendFileSync(at("calls.jsonl"), JSON.stringify([name, ...args]) + "\\n");
const word = fs.existsSync(at("fail")) ? fs.readFileSync(at("fail"), "utf8") : null;
if (word && args.includes(word)) {
  console.error("no chain for Apple Distribution: Rehearsal (REHEARSAL0) with " + args.join(" "));
  process.exit(1);
}
const has = (flag) => args.includes(flag);
const valued = (flag) => args[args.indexOf(flag) + 1];

function parse(text) {
  const tokens = text.match(/<[^?!][^>]*>|[^<]+/g).filter((token) => token.trim() !== "");
  let i = tokens.findIndex((token) => token.startsWith("<plist")) + 1;
  const plain = (s) => s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  const node = () => {
    const open = tokens[i++];
    if (open === "<true/>") return true;
    if (open === "<false/>") return false;
    const close = open.replace("<", "</");
    if (open === "<dict>") {
      const out = {};
      while (tokens[i] !== close) {
        const key = plain(tokens[i + 1]);
        i += 3;
        out[key] = node();
      }
      i++;
      return out;
    }
    if (open === "<array>") {
      const out = [];
      while (tokens[i] !== close) out.push(node());
      i++;
      return out;
    }
    const value = tokens[i] === close ? "" : plain(tokens[i++]);
    i++;
    return value;
  };
  return node();
}

if (name === "plutil") {
  const [, key, raw, , , file] = args;
  if (raw !== "raw") process.exit(2);
  let value = parse(fs.readFileSync(file, "utf8"));
  for (const step of key.split(/(?<!\\\\)\\./)) value = value?.[step.replaceAll("\\\\.", ".")];
  if (value === undefined) process.exit(1);
  console.log(Array.isArray(value) ? value.length : value);
} else if (name === "ditto") {
  const done = has("-c") ? spawnSync("/usr/bin/tar", ["-cf", args.at(-1), args.at(-2)]) : spawnSync("/bin/cp", ["-R", args[0], args[1]]);
  process.exit(done.status);
} else if (name === "codesign") {
  const target = args.at(-1);
  if (has("--sign")) {
    const sum = (await import("node:crypto")).createHash("sha256").update(args.join()).digest("hex");
    if (fs.statSync(target).isDirectory()) {
      fs.mkdirSync(path.join(target, "_CodeSignature"), { recursive: true });
      fs.writeFileSync(path.join(target, "_CodeSignature", "CodeResources"), sum);
      if (has("--entitlements")) fs.copyFileSync(valued("--entitlements"), at("rights.plist"));
    }
  } else if (has("-d")) process.stdout.write(fs.readFileSync(at(fs.existsSync(at("other-rights.plist")) ? "other-rights.plist" : "rights.plist")));
} else if (name === "security") {
  if (args[0] === "cms") {
    const done = spawnSync("/usr/bin/openssl", ["smime", "-verify", "-noverify", "-inform", "der", "-in", valued("-i"), "-out", valued("-o")]);
    process.exit(done.status);
  }
  if (args[0] === "list-keychains" && !has("-s")) console.log('    "/Users/someone/Library/Keychains/login.keychain-db"\\n    "/Library/Keychains/System.keychain"');
  if (args[0] === "create-keychain") fs.writeFileSync(args.at(-1), "");
  if (args[0] === "import") fs.copyFileSync(args[1], at("imported-" + path.basename(args[1])));
  if (args[0] === "delete-keychain") fs.rmSync(args.at(-1));
}
`;

const BUILD = { release: "v0.3.0", archive: "app-ios_v0.3.0.tar.gz", bundleId: "org.example.trail", name: "My <copy> & me", googleClientId: "1-a.apps.googleusercontent.com" };

// The project's own script, as app's release carries one: it writes the app of its settings.
const ARCHIVE = `#!/usr/bin/env bash
set -euo pipefail
archive="$1"; shift
for setting in "$@"; do export "\${setting?}"; done
app="$archive/Products/Applications/App.app"
mkdir -p "$app/Frameworks/Inner.framework/Frameworks"
cd "$(dirname "$0")/App/App"
cp -R public "$app/public"
env | cut -d= -f1 > "$archive/names"
xml() { sed -e 's/&/\\&amp;/g' -e 's/</\\&lt;/g' -e 's/>/\\&gt;/g' <<< "$1"; }
head='<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>'
echo "$head<key>CFBundleIdentifier</key><string>$APP_BUNDLE_ID</string><key>CFBundleShortVersionString</key><string>0.3.0</string><key>CFBundleVersion</key><string>$CURRENT_PROJECT_VERSION</string><key>CFBundleDisplayName</key><string>$(xml "$APP_NAME")</string><key>GoogleClientID</key><string>$APP_GOOGLE_CLIENT_ID</string><key>ITSAppUsesNonExemptEncryption</key><false/></dict></plist>" > "$app/Info.plist"
echo "$head<key>NSPrivacyTracking</key><false/></dict></plist>" > "$app/PrivacyInfo.xcprivacy"
echo inner > "$app/Frameworks/Inner.framework/Frameworks/libdeep.dylib"
# more
`;

// The folder ios.mjs writes, with the stand-ins beside it.
function world({ more = "" } = {}) {
  const dir = folder();
  const project = path.join(dir, "of-project");
  fs.mkdirSync(path.join(project, "ios", "App", "App"), { recursive: true });
  fs.writeFileSync(path.join(project, "ios", "archive.sh"), ARCHIVE.replace("# more", more), { mode: 0o755 });
  const files = path.join(dir, "files");
  fs.mkdirSync(path.join(files, "web", "assets"), { recursive: true });
  fs.writeFileSync(path.join(files, "web", "index.html"), "the page of the shell");
  fs.writeFileSync(path.join(files, "web", "assets", "a.js"), "1");
  fs.writeFileSync(path.join(files, "build.json"), JSON.stringify(BUILD));
  assert.equal(spawnSync("/usr/bin/tar", ["-czf", path.join(files, BUILD.archive), "-C", project, "."]).status, 0);
  const state = path.join(dir, "programs");
  fs.mkdirSync(state);
  fs.writeFileSync(path.join(state, "package.json"), '{"type":"module"}');
  const tools = { tar: "/usr/bin/tar" };
  for (const name of ["codesign", "ditto", "plutil", "security"]) {
    tools[name] = path.join(state, name);
    fs.writeFileSync(tools[name], `#!${process.execPath}\n${STAND_IN}`, { mode: 0o755 });
  }
  const lines = [];
  const calls = (program) =>
    fs
      .readFileSync(path.join(state, "calls.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
      .filter(([name]) => name === program)
      .map(([, ...args]) => args);
  return { dir, files, work: path.join(dir, "work"), ipa: path.join(dir, "out", "App.ipa"), state, tools, lines, say: (line) => lines.push(line), calls };
}

const built = (options) => {
  const w = world(options);
  build({ ...w, number: "41" });
  return w;
};
const secrets = (options = {}) => throwaway({ dir: folder(), bundleId: BUILD.bundleId, ...options });
const refused = (work, pattern) =>
  assert.throws(work, (error) => {
    assert.ok(error instanceof Refusal, error.stack);
    assert.match(error.message, pattern);
    return true;
  });
const temporary = () => fs.readdirSync(os.tmpdir()).filter((name) => /^ios-(sign|rehearsal)-/.test(name));

test("the app is built of the project, its page and the settings, and no secret reaches the project's script", () => {
  const w = world();
  const env = { ...process.env, IOS_CERTIFICATE_KEY: "k", APP_STORE_CONNECT_KEY: "k", GITHUB_ENV: "/tmp/env", GITHUB_PATH: "/tmp/path", DEVELOPER_DIR: "/Applications/Xcode" };
  build({ ...w, number: "41", env });
  assert.match(w.lines.join("\n"), /org\.example\.trail 0\.3\.0, build 41, is archived without a signature; its page has 2 files/);
  const names = fs.readFileSync(path.join(w.work, "App.xcarchive", "names"), "utf8").split("\n");
  assert.ok(names.includes("DEVELOPER_DIR"));
  assert.ok(!names.some((name) => /^IOS_|^APP_STORE_CONNECT_|^GITHUB_/.test(name)), names.join());
  refused(() => build({ ...w, number: "41" }), /is there already/);
  refused(() => build({ ...w, work: path.join(w.dir, "other"), number: "0" }), /"0" is no number of a build/);
});

test("an app built otherwise than asked is refused, by what differs", () => {
  for (const [more, pattern] of [
    [`sed -i 's/>41</>42</' "$app/Info.plist"`, /CFBundleVersion "42", not "41"/],
    [`sed -i 's/<key>GoogleClientID.*googleusercontent.com<.string>//' "$app/Info.plist"`, /GoogleClientID null, not "1-a/],
    [`sed -i 's/<false/<true/' "$app/Info.plist"`, /ITSAppUsesNonExemptEncryption "true", not "false"/],
    [`rm "$app/PrivacyInfo.xcprivacy"`, /no privacy file that says it does not track/],
    [`echo x > "$app/public/more.js"`, /more\.js differs/],
    [`echo x > "$app/public/index.html"`, /index\.html differs/],
    [`rm -r "$app"`, /left no App\.app/],
    [`echo "error: no such module" >&2; exit 65`, /the app archived: archive\.sh ended with 65: error: no such module/],
  ]) {
    const w = world({ more });
    refused(() => build({ ...w, number: "41" }), pattern);
  }
});

test("ready holds the certificate, its key and the profile to one another and to the app, and says until when", () => {
  const w = world();
  ready({ ...w, env: secrets() });
  assert.match(w.lines[0], /^the certificate is good until \d{4}-\d\d-\d\d$/);
  assert.match(w.lines[1], /^the profile is good until \d{4}-\d\d-\d\d$/);
  const good = secrets();
  const other = secrets();
  const pem = `-----BEGIN CERTIFICATE-----\n${good.IOS_CERTIFICATE.match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----\n`;
  ready({ ...w, env: { ...good, IOS_CERTIFICATE: pem, IOS_PROFILE: good.IOS_PROFILE.match(/.{1,76}/g).join("\n") } });
  for (const [env, pattern] of [
    [{}, new RegExp(`no ${SECRETS.join(", ")}: the secrets of the environment`)],
    [{ ...good, IOS_PROFILE: " " }, /^no IOS_PROFILE: /],
    [{ ...good, IOS_CERTIFICATE: "not/base64!" }, /IOS_CERTIFICATE is not a file in base64/],
    [{ ...good, IOS_CERTIFICATE: "AAAA" }, /IOS_CERTIFICATE is not a certificate/],
    [{ ...good, IOS_CERTIFICATE_KEY: "AAAA" }, /IOS_CERTIFICATE_KEY is not a private key/],
    [{ ...good, IOS_CERTIFICATE_KEY: other.IOS_CERTIFICATE_KEY }, /IOS_CERTIFICATE_KEY is not the key of IOS_CERTIFICATE/],
    [{ ...good, IOS_PROFILE: "AAAA" }, /IOS_PROFILE read as Apple's \.mobileprovision: security ended with/],
    [{ ...good, IOS_PROFILE: other.IOS_PROFILE }, /IOS_PROFILE does not hold IOS_CERTIFICATE/],
    [secrets({ bundleId: "org.example.other" }), /IOS_PROFILE is not the profile of org\.example\.trail/],
    [secrets({ profile: (v) => ({ ...v, ProvisionedDevices: ["1"] }) }), /not a profile of the kind App Store Connect/],
    [secrets({ profile: (v) => ({ ...v, Entitlements: { ...v.Entitlements, "get-task-allow": true } }) }), /not a profile of the kind App Store Connect/],
    [secrets({ profile: (v) => ({ ...v, TeamIdentifier: [] }) }), /IOS_PROFILE names no team/],
  ]) {
    refused(() => ready({ ...w, env }), pattern);
  }
});

test("the end of the certificate and of the profile is warned of in time, and past it nothing is signed", () => {
  const w = world();
  const env = secrets({ days: 60 });
  const soon = (days) => new Date(Date.now() + days * 24 * 60 * 60_000);
  ready({ ...w, env });
  assert.match(w.lines[0], /^WARNING: the certificate is over on \d{4}-\d\d-\d\d, in (59|60) days: make a new one/);
  assert.match(w.lines[1], /^WARNING: the profile is over on /);
  refused(() => ready({ ...w, env, now: soon(61) }), /the certificate was over on \d{4}-\d\d-\d\d: a new one is made in Apple's account/);
  refused(() => ready({ ...w, env: secrets({ profile: (v) => ({ ...v, ExpirationDate: soon(-1) }) }) }), /the profile was over on/);
});

test("the app is signed inside out in a keychain of its own, and nothing of it is left", () => {
  const w = built();
  const env = secrets();
  const before = temporary();
  sign({ ...w, env });
  assert.match(w.lines.at(-1), /org\.example\.trail is signed and packed: \d+ bytes/);
  assert.deepEqual(temporary(), before);

  const signed = w.calls("codesign").filter((args) => args.includes("--sign"));
  assert.deepEqual(
    signed.map((args) => args.at(-1).replace(/^.*Payload\//, "")),
    ["App.app/Frameworks/Inner.framework/Frameworks/libdeep.dylib", "App.app/Frameworks/Inner.framework", "App.app"],
  );
  assert.deepEqual(signed.map((args) => args.includes("--entitlements")), [false, false, true]);
  for (const args of signed) assert.match(args[args.indexOf("--sign") + 1], /^[0-9A-F]{40}$/);

  const security = w.calls("security");
  const keychain = security.find(([command]) => command === "create-keychain").at(-1);
  const lists = security.filter((args) => args[0] === "list-keychains" && args.includes("-s")).map((args) => args.slice(4));
  const old = ["/Users/someone/Library/Keychains/login.keychain-db", "/Library/Keychains/System.keychain"];
  assert.deepEqual(lists, [[keychain, ...old], old]);
  assert.deepEqual(security.at(-1), ["delete-keychain", keychain]);
  assert.match(fs.readFileSync(path.join(w.state, "imported-key.pem"), "utf8"), /^-----BEGIN PRIV/);

  const listed = spawnSync("/usr/bin/tar", ["-tf", w.ipa], { encoding: "utf8" }).stdout;
  assert.match(listed, /^Payload\/App\.app\/embedded\.mobileprovision$/m);
  refused(() => sign({ ...w, env }), /App\.ipa is there already/);
});

test("a signature that fails leaves no keychain, and its words name no holder and no password", () => {
  const w = built();
  fs.writeFileSync(path.join(w.state, "fail"), "--entitlements");
  const before = temporary();
  assert.throws(
    () => sign({ ...w, env: secrets() }),
    (error) => {
      assert.match(error.message, /the app signed: codesign ended with 1: no chain for … with/);
      assert.doesNotMatch(error.message, /REHEARSAL0/);
      return true;
    },
  );
  assert.deepEqual(w.calls("security").at(-1)[0], "delete-keychain");
  assert.deepEqual(temporary(), before);

  const locked = built();
  fs.writeFileSync(path.join(locked.state, "fail"), "unlock-keychain");
  assert.throws(
    () => sign({ ...locked, env: secrets() }),
    (error) => {
      assert.match(error.message, /the keychain opened: security ended with 1/);
      assert.doesNotMatch(error.message, /[0-9a-f]{48}/);
      return true;
    },
  );
  assert.deepEqual(locked.calls("security").at(-1)[0], "delete-keychain");
});

test("a signature without the rights asked, a program inside the app and no build are refused", () => {
  const w = built();
  fs.writeFileSync(path.join(w.state, "other-rights.plist"), plistOf({ "application-identifier": "REHEARSAL0.org.example.trail", "beta-reports-active": true }));
  refused(() => sign({ ...w, env: secrets() }), /does not give the app com\.apple\.developer\.team-identifier as asked/);
  assert.ok(!fs.existsSync(w.ipa));
  const inside = built({ more: `mkdir -p "$app/PlugIns/Share.appex"` });
  refused(() => sign({ ...inside, env: secrets() }), /the app has PlugIns\/Share\.appex inside/);
  const none = world();
  refused(() => sign({ ...none, env: secrets() }), /no app built in/);
});

test("the rehearsal makes its own certificate and profile, signs by them and leaves nothing", () => {
  const w = built();
  const before = temporary();
  rehearse(w);
  assert.match(w.lines.at(-1), /the signature is rehearsed/);
  assert.deepEqual(temporary(), before);
});

test("the command line: no words, a wrong command and a refusal end it with a line and no stack", () => {
  const w = world();
  for (const [args, pattern] of [
    [[], /^ios: usage: ios-mac build/],
    [["sign", w.files], /^ios: usage: /],
    [["build", w.files, "x", w.work], /^ios: "x" is no number of a build$/m],
  ]) {
    const done = spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: {} });
    assert.equal(done.status, 1);
    assert.match(done.stderr, pattern);
    assert.doesNotMatch(done.stderr, /\n\s+at /);
  }
});
