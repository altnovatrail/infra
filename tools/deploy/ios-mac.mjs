// ios-mac: the app for iOS built and signed, on a Mac with Xcode chosen by DEVELOPER_DIR. On Node.js
// alone: no package of tools/ is installed there, and nothing here imports the checks of the list,
// which need them; they passed on Linux, where ios.mjs wrote <files>.
//
//   node tools/deploy/ios-mac.mjs build <files> <number> <work>
//   node tools/deploy/ios-mac.mjs ready <files>
//   node tools/deploy/ios-mac.mjs sign <files> <work> <app.ipa>
//
// build: the project of <files> with its page, archived without a signature by the project's own
//   ios/archive.sh into <work>/App.xcarchive, and the app in it held to what was asked: the ID, the
//   version, the number, the name, Google's client, the answer about encryption, the privacy file
//   and the page. <work> must not be there yet. It takes no secret, and hands neither the
//   names below nor the runner's own variables on to the project's scripts.
// ready: the certificate, its key and the profile go together, are the app's and are not over; the
//   days they end, and a warning well before. Asked before the build, which takes minutes.
// sign: the same, then the app signed in a keychain of its own, which goes with the command, the
//   signature read back, and <app.ipa> packed.
//
// The secrets of ready and sign, each a variable of the environment:
//   IOS_CERTIFICATE      the certificate "Apple Distribution": Apple's .cer file in base64, or PEM;
//   IOS_CERTIFICATE_KEY  its private key, PEM;
//   IOS_PROFILE          the App Store profile, Apple's .mobileprovision file in base64.
// The team is the profile's. No line written names the team, the certificate's holder or the profile.

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildOf, numberOf, Refusal, sayer, SECRETS as SENDING } from "./testflight.mjs";

export const SECRETS = ["IOS_CERTIFICATE", "IOS_CERTIFICATE_KEY", "IOS_PROFILE"];

// macOS' own programs, by their absolute paths: no folder on PATH decides one. The tests put
// stand-ins in their places.
export const TOOLS = { codesign: "/usr/bin/codesign", ditto: "/usr/bin/ditto", plutil: "/usr/bin/plutil", security: "/usr/bin/security", tar: "/usr/bin/tar" };

// A build opens in TestFlight for 90 days: warned this long before the end, whoever sends builds in
// time hears of it from one of them at least.
const WARN_DAYS = 90;
const DAY = 24 * 60 * 60_000;

// A program run to its end, its output as text; `what` is what a refusal says it was for. Its words
// are in the refusal too, but for the ones of `hide`: a certificate names its holder.
function run(program, args, { what, hide = [], ...options }) {
  const done = spawnSync(program, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
  if (done.error) throw new Refusal(`${what}: ${path.basename(program)} cannot be run: ${done.error.message}`);
  if (done.status !== 0) {
    const words = hide.reduce((text, word) => text.replaceAll(word, "…"), `${done.stderr ?? ""}${done.stdout ?? ""}`);
    throw new Refusal(`${what}: ${path.basename(program)} ended with ${done.status ?? done.signal}: ${words.trim().slice(-2000)}`);
  }
  return done.stdout ?? "";
}

// A value of a property list by its key path, or null when it has none.
function valueOf(tools, file, key) {
  const done = spawnSync(tools.plutil, ["-extract", key, "raw", "-o", "-", file], { encoding: "utf8" });
  if (done.error) throw new Refusal(`plutil cannot be run: ${done.error.message}`);
  return done.status === 0 ? done.stdout.trimEnd() : null;
}

const filesOf = (dir) =>
  fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();

const appOf = (work) => path.join(work, "App.xcarchive", "Products", "Applications", "App.app");

// The app built is the one asked for.
function appHolds(tools, app, { build, number, web }) {
  const wanted = {
    CFBundleIdentifier: build.bundleId,
    CFBundleShortVersionString: build.version,
    CFBundleVersion: number,
    CFBundleDisplayName: build.name,
    GoogleClientID: build.googleClientId,
    ITSAppUsesNonExemptEncryption: "false",
  };
  for (const [key, value] of Object.entries(wanted)) {
    const got = valueOf(tools, path.join(app, "Info.plist"), key);
    if (got !== value) throw new Refusal(`the app built has ${key} ${JSON.stringify(got)}, not ${JSON.stringify(value)}`);
  }
  if (valueOf(tools, path.join(app, "PrivacyInfo.xcprivacy"), "NSPrivacyTracking") !== "false") throw new Refusal("the app built has no privacy file that says it does not track: Apple refuses such a build");
  const page = path.join(app, "public");
  if (!fs.existsSync(page)) throw new Refusal("the app built has no page in it");
  const names = filesOf(web);
  const differs = [...new Set([...names, ...filesOf(page)])].find((name) => {
    const [from, to] = [path.join(web, name), path.join(page, name)];
    return !fs.existsSync(from) || !fs.existsSync(to) || !fs.readFileSync(from).equals(fs.readFileSync(to));
  });
  if (differs) throw new Refusal(`the page in the app built is not the one written for it: ${differs} differs`);
  return names.length;
}

export function build({ files, number, work, tools = TOOLS, env = process.env, say = () => {} }) {
  const asked = buildOf(path.join(files, "build.json"));
  numberOf(number);
  if (fs.existsSync(work)) throw new Refusal(`${work} is there already: a build goes into a folder of its own`);
  const project = path.join(work, "project");
  fs.mkdirSync(project, { recursive: true });
  run(tools.tar, ["-xzf", path.join(files, asked.archive), "-C", project], { what: `${asked.archive} unpacked` });
  const web = path.join(files, "web");
  fs.cpSync(web, path.join(project, "ios", "App", "App", "public"), { recursive: true });
  // Without the runner's own variables either: by the files GITHUB_ENV and GITHUB_PATH name, what
  // the project runs could put a program or a setting before the steps that hold the secrets.
  const clean = Object.fromEntries(Object.entries(env).filter(([name]) => ![...SECRETS, ...SENDING].includes(name) && !/^(ACTIONS|GITHUB|RUNNER)_/.test(name)));
  const settings = [`APP_BUNDLE_ID=${asked.bundleId}`, `APP_NAME=${asked.name}`, `APP_GOOGLE_CLIENT_ID=${asked.googleClientId}`, `CURRENT_PROJECT_VERSION=${number}`];
  run(path.join(project, "ios", "archive.sh"), [path.join(work, "App.xcarchive"), ...settings], { what: "the app archived", env: clean });
  const app = appOf(work);
  if (!fs.existsSync(app)) throw new Refusal("ios/archive.sh left no App.app in its archive");
  const pages = appHolds(tools, app, { build: asked, number, web });
  say(`${asked.bundleId} ${asked.version}, build ${number}, is archived without a signature; its page has ${pages} files`);
}

const base64 = (name, text) => {
  const plain = text.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+=*$/.test(plain)) throw new Refusal(`${name} is not a file in base64`);
  return Buffer.from(plain, "base64");
};

const left = (what, end, now, say) => {
  const day = end.toISOString().slice(0, 10);
  if (end <= now) throw new Refusal(`the ${what} was over on ${day}: a new one is made in Apple's account, and the secrets are set anew, as SELF-HOSTING.md has it`);
  const days = Math.floor((end - now) / DAY);
  if (days <= WARN_DAYS) say(`WARNING: the ${what} is over on ${day}, in ${days} ${days === 1 ? "day" : "days"}: make a new one in Apple's account and set the secrets anew before that`);
  else say(`the ${what} is good until ${day}`);
};

// The certificate, its key and the profile out of the environment, each held to the others and to
// the app. `dir` is a folder of the caller's, for the profile's file and its property list.
function identityOf({ bundleId, dir, tools, env, now, say }) {
  const missing = SECRETS.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Refusal(`no ${missing.join(", ")}: the secrets of the environment this job runs in, as SELF-HOSTING.md has them`);
  const [certText, keyText, profileText] = SECRETS.map((name) => env[name].trim());
  let certificate;
  let key;
  try {
    certificate = new crypto.X509Certificate(certText.startsWith("-----BEGIN") ? certText : base64("IOS_CERTIFICATE", certText));
  } catch (error) {
    if (error instanceof Refusal) throw error;
    throw new Refusal("IOS_CERTIFICATE is not a certificate: it is Apple's .cer file in base64");
  }
  try {
    key = crypto.createPrivateKey(keyText);
  } catch {
    throw new Refusal("IOS_CERTIFICATE_KEY is not a private key: it is the whole text of the PEM file the request for the certificate was made with, without a password");
  }
  if (!certificate.checkPrivateKey(key)) throw new Refusal("IOS_CERTIFICATE_KEY is not the key of IOS_CERTIFICATE: the certificate was asked for with another");

  const profile = path.join(dir, "embedded.mobileprovision");
  fs.writeFileSync(profile, base64("IOS_PROFILE", profileText), { mode: 0o600 });
  const plist = path.join(dir, "profile.plist");
  run(tools.security, ["cms", "-D", "-i", profile, "-o", plist], { what: "IOS_PROFILE read as Apple's .mobileprovision" });
  const of = (name) => valueOf(tools, plist, name);
  const team = of("TeamIdentifier.0");
  if (!/^[A-Z0-9]{10}$/.test(team ?? "")) throw new Refusal("IOS_PROFILE names no team");
  if (of("Entitlements.application-identifier") !== `${team}.${bundleId}`) throw new Refusal(`IOS_PROFILE is not the profile of ${bundleId}`);
  if (of("ProvisionedDevices") !== null || of("ProvisionsAllDevices") !== null || of("Entitlements.get-task-allow") !== "false" || of("Entitlements.beta-reports-active") !== "true") {
    throw new Refusal("IOS_PROFILE is not a profile of the kind App Store Connect: another kind goes to devices named one by one, and TestFlight takes none");
  }
  const count = Number(of("DeveloperCertificates") ?? 0);
  const held = Array.from({ length: count }, (_, i) => Buffer.from((of(`DeveloperCertificates.${i}`) ?? "").replace(/\s+/g, ""), "base64"));
  if (!held.some((one) => one.equals(certificate.raw))) throw new Refusal("IOS_PROFILE does not hold IOS_CERTIFICATE: the profile is made anew with the certificate in it");
  const ends = new Date(of("ExpirationDate") ?? "");
  if (Number.isNaN(ends.getTime())) throw new Refusal("IOS_PROFILE names no day it ends");
  left("certificate", new Date(certificate.validTo), now, say);
  left("profile", ends, now, say);
  // The holder's names in the certificate, the longest first, so that a part of one hides no other.
  const hide = [team, ...certificate.subject.split("\n").map((line) => line.slice(line.indexOf("=") + 1))].filter((word) => word.length > 2).sort((a, b) => b.length - a.length);
  return { certificate, key, profile, team, hide };
}

// Work in a folder that only this user reads and that goes whatever happens.
function inFolder(work) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ios-sign-"));
  try {
    return work(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function ready({ files, tools = TOOLS, env = process.env, now = new Date(), say = () => {} }) {
  const { bundleId } = buildOf(path.join(files, "build.json"));
  inFolder((dir) => identityOf({ bundleId, dir, tools, env, now, say }));
}

// The certificate and its key in a keychain made for this alone, first in the user's list while
// `work` runs: codesign builds the chain to Apple's root over the list.
function inKeychain({ certificate, key, hide, dir, tools }, work) {
  const keychain = path.join(dir, "signing.keychain-db");
  const password = crypto.randomBytes(24).toString("hex");
  const security = (what, ...args) => run(tools.security, args, { what, hide: [password, ...hide] });
  const list = security("the list of keychains", "list-keychains", "-d", "user")
    .split("\n")
    .map((line) => line.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
  security("a keychain made", "create-keychain", "-p", password, keychain);
  try {
    security("the keychain kept open", "set-keychain-settings", "-lut", "3600", keychain);
    security("the keychain opened", "unlock-keychain", "-p", password, keychain);
    const [cer, pem] = [path.join(dir, "certificate.cer"), path.join(dir, "key.pem")];
    fs.writeFileSync(cer, certificate.raw, { mode: 0o600 });
    fs.writeFileSync(pem, key.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
    security("the certificate put into the keychain", "import", cer, "-k", keychain, "-T", tools.codesign);
    security("the key put into the keychain", "import", pem, "-k", keychain, "-T", tools.codesign);
    // Without it codesign asks for the password in a window nobody sees.
    security("the key opened to codesign", "set-key-partition-list", "-S", "apple-tool:,apple:", "-s", "-k", password, keychain);
    security("the keychain put into the list", "list-keychains", "-d", "user", "-s", keychain, ...list);
    return work(keychain);
  } finally {
    spawnSync(tools.security, ["list-keychains", "-d", "user", "-s", ...list]);
    spawnSync(tools.security, ["delete-keychain", keychain]);
  }
}

const escaped = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// What the app may do by its signature: the four entries of every app of App Store Connect. The app
// asks for no capability, and a profile that gives more gives it for nothing.
export const entitlementsOf = ({ team, bundleId }) => ({ "application-identifier": `${team}.${bundleId}`, "beta-reports-active": true, "com.apple.developer.team-identifier": team, "get-task-allow": false });

const nodeOf = (value) => {
  if (typeof value === "boolean") return `<${value}/>`;
  if (typeof value === "number") return `<integer>${value}</integer>`;
  if (typeof value === "string") return `<string>${escaped(value)}</string>`;
  if (value instanceof Date) return `<date>${value.toISOString().slice(0, 19)}Z</date>`;
  if (Buffer.isBuffer(value)) return `<data>${value.toString("base64")}</data>`;
  if (Array.isArray(value)) return `<array>${value.map(nodeOf).join("")}</array>`;
  return `<dict>${Object.entries(value)
    .map(([key, one]) => `<key>${escaped(key)}</key>${nodeOf(one)}`)
    .join("")}</dict>`;
};

export const plistOf = (value) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">${nodeOf(value)}</plist>\n`;

// The code inside the app that has a signature of its own, the deepest first: an outer signature
// seals the inner ones.
function codeInside(app) {
  const all = fs.readdirSync(app, { recursive: true, withFileTypes: true }).map((entry) => path.relative(app, path.join(entry.parentPath, entry.name)));
  const programs = all.find((name) => /\.(appex|app|xpc)$/.test(name));
  if (programs) throw new Refusal(`the app has ${programs} inside: another program needs a profile of its own, and this signs one app`);
  return all.filter((name) => /\.(framework|dylib)$/.test(name)).sort((a, b) => b.split(path.sep).length - a.split(path.sep).length || a.localeCompare(b));
}

export function sign({ files, work, ipa, tools = TOOLS, env = process.env, now = new Date(), say = () => {} }) {
  const { bundleId } = buildOf(path.join(files, "build.json"));
  if (!fs.existsSync(appOf(work))) throw new Refusal(`no app built in ${work}: the build comes first`);
  if (fs.existsSync(ipa)) throw new Refusal(`${ipa} is there already`);
  inFolder((dir) => {
    const { certificate, key, profile, team, hide } = identityOf({ bundleId, dir, tools, env, now, say });
    const payload = path.join(dir, "Payload");
    fs.mkdirSync(payload);
    const app = path.join(payload, "App.app");
    run(tools.ditto, [appOf(work), app], { what: "the app copied" });
    // Written anew, not copied: the copy would keep the mode of a secret's file, and the app's are read by all.
    fs.writeFileSync(path.join(app, "embedded.mobileprovision"), fs.readFileSync(profile));
    const wanted = entitlementsOf({ team, bundleId });
    const entitlements = path.join(dir, "entitlements.plist");
    fs.writeFileSync(entitlements, plistOf(wanted));
    inKeychain({ certificate, key, hide, dir, tools }, (keychain) => {
      // By the certificate's own sum: a name could be another's in the user's keychains.
      const by = ["--force", "--sign", certificate.fingerprint.replaceAll(":", ""), "--keychain", keychain, "--timestamp=none", "--generate-entitlement-der"];
      for (const name of codeInside(app)) run(tools.codesign, [...by, path.join(app, name)], { what: `${name} signed`, hide });
      run(tools.codesign, [...by, "--entitlements", entitlements, app], { what: "the app signed", hide });
    });
    run(tools.codesign, ["--verify", "--strict", "--deep", app], { what: "the signature read back", hide });
    const read = path.join(dir, "signed.plist");
    fs.writeFileSync(read, run(tools.codesign, ["-d", "--entitlements", "-", "--xml", app], { what: "the rights of the signature read back", hide }));
    for (const [name, value] of Object.entries(wanted)) {
      if (valueOf(tools, read, name.replaceAll(".", "\\.")) !== String(value)) throw new Refusal(`the signature does not give the app ${name} as asked`);
    }
    fs.mkdirSync(path.dirname(ipa), { recursive: true });
    run(tools.ditto, ["-c", "-k", "--norsrc", "--keepParent", "Payload", ipa], { what: "the app packed", cwd: dir });
    say(`${bundleId} is signed and packed: ${fs.statSync(ipa).size} bytes`);
  });
}

const USAGE = "usage: ios-mac build <files> <number> <work> | ios-mac ready <files> | ios-mac sign <files> <work> <app.ipa>";

function main([command, ...args]) {
  const say = sayer("ios");
  const [files, ...rest] = args;
  if (command === "build" && args.length === 3) return build({ files: path.resolve(files), number: rest[0], work: path.resolve(rest[1]), say });
  if (command === "ready" && args.length === 1) return ready({ files: path.resolve(files), say });
  if (command === "sign" && args.length === 3) return sign({ files: path.resolve(files), work: path.resolve(rest[0]), ipa: path.resolve(rest[1]), say });
  throw new Refusal(USAGE);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Refusal ? `ios: ${error.message}` : error);
    process.exit(1);
  }
}
