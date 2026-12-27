import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { createTempDatabase } from "./db/temp-database.mjs";
import { startServer } from "./e2e-server.mjs";

/**
 * The real nginx files with a real browser: the old address keeps people's meals
 * reachable, and accounts only exist on the new one.
 */
const adminUrl = process.env.TEST_DATABASE_URL;
if (!adminUrl) {
  if (process.env.CI) throw new Error("TEST_DATABASE_URL is not set");
  console.log("E2E NEW ADDRESS SKIPPED: TEST_DATABASE_URL is not set");
  process.exit(0);
}

const APP_PORT = 3108;
const HTTP_PORT = 3180;
const HTTPS_PORT = 3443;
const DOMAIN = "vorood.example";
const OLD = "188.212.98.190";
const INVITE = "e2e-invite-code";
const outDir = process.env.E2E_OUT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });
const shot = (page, name) => page.screenshot({ path: path.join(outDir, `${name}.png`) });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vorood-nginx-"));
const deployFile = (name) =>
  fs.readFileSync(new URL(`../deploy/nginx/${name}`, import.meta.url), "utf8");

function startNginx() {
  execFileSync(
    "openssl",
    ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"].concat(
      ["-days", "1", "-subj", `/CN=${DOMAIN}`, "-addext", `subjectAltName=DNS:${DOMAIN}`],
      ["-keyout", path.join(dir, "privkey.pem"), "-out", path.join(dir, "fullchain.pem")],
    ),
    { stdio: "ignore" },
  );
  fs.mkdirSync(path.join(dir, "snippets"));
  fs.writeFileSync(
    path.join(dir, "snippets/vorood-proxy.conf"),
    deployFile("vorood-proxy.conf").replace("127.0.0.1:3000", `127.0.0.1:${APP_PORT}`),
  );
  // Only ports and paths differ from the server.
  const site = deployFile("vorood-https.conf")
    .replace(/^\s*listen \[::\].*\n/gm, "")
    .replaceAll("listen 80", `listen 127.0.0.1:${HTTP_PORT}`)
    .replaceAll("listen 443", `listen 127.0.0.1:${HTTPS_PORT}`)
    .replaceAll(`/etc/letsencrypt/live/${DOMAIN}`, dir)
    .replaceAll("/var/www/letsencrypt", path.join(dir, "acme"));
  const temp = ["client_body", "proxy", "fastcgi", "uwsgi", "scgi"]
    .map((name) => `${name}_temp_path ${dir}/${name};`)
    .join("\n");
  const config = path.join(dir, "nginx.conf");
  fs.writeFileSync(
    config,
    `daemon off;\npid ${dir}/nginx.pid;\nerror_log ${dir}/error.log;\nevents {}\n` +
      `http {\naccess_log off;\n${temp}\n${site}\n}\n`,
  );
  const args = ["-p", dir, "-c", config, "-e", path.join(dir, "error.log")];
  const env = { ...process.env, PATH: `${process.env.PATH}:/usr/sbin` };
  execFileSync("nginx", ["-t", ...args], { env, stdio: "pipe" });
  return spawn("nginx", args, { env, stdio: "ignore" });
}

/** @param {{ secure?: boolean, host: string, path?: string, body?: object, headers?: object }} options */
function send({ secure = false, host, path: url = "/api/auth/session", body, headers = {} }) {
  return new Promise((resolve, reject) => {
    const request = (secure ? https : http).request(
      {
        host: "127.0.0.1",
        port: secure ? HTTPS_PORT : HTTP_PORT,
        servername: host,
        rejectUnauthorized: false,
        path: url,
        method: body ? "POST" : "GET",
        headers: { host, "content-type": "application/json", ...headers },
      },
      (response) => {
        let text = "";
        response.on("data", (chunk) => (text += chunk));
        response.on("end", () =>
          resolve({ status: response.statusCode, headers: response.headers, text }),
        );
      },
    );
    request.on("error", reject);
    request.end(body && JSON.stringify(body));
  });
}

const database = await createTempDatabase(adminUrl);
const app = await startServer(APP_PORT, {
  VOROOD_AUTH: "on",
  APP_ORIGIN: `https://${DOMAIN}`,
  DATABASE_URL: database.url,
  VOROOD_INVITE_CODE: INVITE,
});
const nginx = startNginx();
const browser = await chromium.launch({
  args: [
    `--host-resolver-rules=MAP ${DOMAIN}:443 127.0.0.1:${HTTPS_PORT}, MAP ${DOMAIN}:80 127.0.0.1:${HTTP_PORT}, MAP ${OLD}:80 127.0.0.1:${HTTP_PORT}`,
  ],
});

try {
  for (let attempt = 0; ; attempt++) {
    try {
      await send({ host: OLD });
      break;
    } catch (error) {
      if (attempt > 40) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  // The old address never gets accounts, whatever the visitor claims.
  const forged = { "x-forwarded-proto": "https", "x-forwarded-host": DOMAIN };
  for (const headers of [{}, forged]) {
    const answer = await send({ host: OLD, headers });
    assert.deepEqual(JSON.parse(answer.text), { enabled: false, newAddress: `https://${DOMAIN}` });
  }
  const login = { username: "somebody", password: "wrong password" };
  const origin = `https://${DOMAIN}`;
  const overHttp = { host: OLD, path: "/api/auth/login", body: login, headers: { ...forged, origin } };
  assert.equal((await send(overHttp)).status, 404);

  // Plain HTTP on the domain only redirects, except for certificate renewal.
  const redirect = await send({ host: DOMAIN, path: "/today?a=1", headers: forged });
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.location, `https://${DOMAIN}/today?a=1`);
  fs.mkdirSync(path.join(dir, "acme/.well-known/acme-challenge"), { recursive: true });
  fs.chmodSync(dir, 0o755);
  fs.writeFileSync(path.join(dir, "acme/.well-known/acme-challenge/token"), "proof");
  assert.equal((await send({ host: DOMAIN, path: "/.well-known/acme-challenge/token" })).text, "proof");
  await assert.rejects(send({ secure: true, host: "other.example" }));

  // A person with meals on the old address takes them to the new one.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "fa-IR",
    ignoreHTTPSErrors: true,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  await page.goto(`http://${OLD}/`);
  await page.getByText("نشانی ورود عوض شده").waitFor();
  assert.equal(await page.getByRole("button", { name: "دانلود فایل پشتیبان" }).count(), 0);
  const storage = JSON.parse(
    fs.readFileSync(new URL("../tests/fixtures/old-build-storage.json", import.meta.url), "utf8"),
  );
  await page.evaluate((data) => {
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
  }, storage);
  await page.goto(`http://${OLD}/today`);
  const notice = page.getByRole("region", { name: "نشانی تازه ورود" });
  await notice.waitFor();
  await shot(page, "new-address-notice");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    notice.getByRole("button", { name: "دانلود فایل پشتیبان" }).click(),
  ]);
  const backup = path.join(dir, "backup.json");
  await download.saveAs(backup);
  await notice.getByRole("link", { name: DOMAIN }).click();
  await page.waitForURL(`https://${DOMAIN}/settings`);
  await page.getByLabel("انتخاب فایل پشتیبان").setInputFiles(backup);
  await page.getByText("وعده از فایل اضافه شد").waitFor();
  assert.equal(await page.getByText("نشانی ورود عوض شده").count(), 0);
  assert.deepEqual(
    JSON.parse(await page.evaluate(() => localStorage.getItem("vorood.diary.v1"))).map((m) => m.id).sort(),
    JSON.parse(storage["vorood.diary.v1"]).map((m) => m.id).sort(),
  );

  // Accounts work on the new address, with a cookie that never travels over HTTP.
  const signup = await send({
    secure: true,
    host: DOMAIN,
    path: "/api/auth/signup",
    headers: { origin },
    body: { username: "sara", password: "four plain old words", inviteCode: INVITE },
  });
  assert.equal(signup.status, 201, signup.text);
  assert.match(String(signup.headers["set-cookie"]), /^__Host-vorood_session=.*Secure/);

  // Inventing another address for every try does not get around the limit of 30.
  const statuses = [];
  for (let i = 0; i < 31; i++) {
    const answer = await send({
      secure: true,
      host: DOMAIN,
      path: "/api/auth/login",
      headers: { origin, "x-forwarded-for": `203.0.113.${i}` },
      body: { username: `nobody${i}`, password: "wrong password" },
    });
    statuses.push(answer.status);
  }
  assert.deepEqual(statuses, [...Array(30).fill(401), 429]);
  console.log("E2E NEW ADDRESS PASS");
} finally {
  await browser.close();
  nginx.kill();
  await app.stop();
  await database.drop();
  fs.rmSync(dir, { recursive: true, force: true });
}
