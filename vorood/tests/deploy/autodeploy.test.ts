import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { connectionEnv } from "../../scripts/db/backup.mjs";
import { findPending } from "../../scripts/db/migrate.mjs";
import { createTestDatabase, skipWithoutDatabase, type TestDatabase } from "../server/test-database";
import { createGpgKey } from "./gpg-key";

const APP = path.resolve(import.meta.dirname, "../..");
const URL = "https://github.com/ahmadshoraka/ahmadshoraka-portfolio";

/**
 * Stand-ins for what needs a real server. The app "runs" from the version that was
 * current at the last restart, and answers unless its app.txt says "broken".
 */
const STUBS: Record<string, string> = {
  id: "echo 0",
  chown: "exit 0",
  runuser: 'while [ "$1" != "--" ]; do shift; done; shift; exec "$@"',
  npm: `
    echo "$1 $2" >> "$VOROOD_DEPLOY_ROOT/npm.log"
    if [ "$1" = ci ]; then
      [ ! -e "$VOROOD_DEPLOY_ROOT/npm-ci-fails" ] || exit 1
      ln -s "${APP}/node_modules" node_modules
    else
      ! grep -q unbuildable app.txt
    fi`,
  systemctl: `
    case "$1" in
      restart) readlink -f "$VOROOD_DEPLOY_ROOT/opt/vorood/current" > "$VOROOD_DEPLOY_ROOT/running" ;;
      is-active) [ -s "$VOROOD_DEPLOY_ROOT/running" ] ;;
    esac`,
  curl: '! grep -q broken "$(cat "$VOROOD_DEPLOY_ROOT/running")/app.txt"',
};

describe("deploy script", { skip: process.platform === "win32" }, () => {
  let root: string;
  let work: string;

  const at = (...parts: string[]) => path.join(root, ...parts);
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();

  function commit(files: Record<string, string>): string {
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(work, "vorood", name)), { recursive: true });
      fs.writeFileSync(path.join(work, "vorood", name), text);
    }
    git(work, "add", "-A");
    git(work, "commit", "-qm", "change");
    git(work, "push", "-q", "origin", "main");
    return git(work, "rev-parse", "HEAD");
  }

  function deploy(...args: string[]) {
    return run("vorood-autodeploy", args);
  }

  function run(script: string, args: string[], env: Record<string, string> = {}) {
    const { status, stdout, stderr } = spawnSync("bash", [path.join(APP, "deploy", script), ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${at("bin")}:${process.env.PATH}`,
        VOROOD_DEPLOY_PATH: `${at("bin")}:${process.env.PATH}`,
        VOROOD_DEPLOY_ROOT: root,
        // Must be ignored: only the settings file counts.
        VOROOD_AUTH: "on",
        DATABASE_URL: "postgres://nobody@127.0.0.1:1/wrong",
        VOROOD_HEALTH_TRIES: "1",
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: `url.${at("remote.git")}.insteadOf`,
        GIT_CONFIG_VALUE_0: `${URL}.git`,
        ...env,
      },
    });
    return { status, log: stdout + stderr };
  }

  const served = () => path.basename(fs.readFileSync(at("running"), "utf8").trim()).split("-")[0];
  const releases = () => fs.readdirSync(at("opt/vorood/releases")).map((name) => name.split("-")[0]);
  const builds = () => fs.readFileSync(at("npm.log"), "utf8").split("\n").filter((l) => l === "run build").length;
  /** Moves the last failure into the past. */
  function wait(minutes: number) {
    const file = at("var/lib/vorood/failed-deploy");
    const [sha, count, time] = fs.readFileSync(file, "utf8").trim().split(" ");
    fs.writeFileSync(file, `${sha} ${count} ${Number(time) - minutes * 60}\n`);
  }

  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "vd-")));
    work = at("work");
    for (const dir of ["bin", "run", "opt", "etc/vorood"]) fs.mkdirSync(at(dir), { recursive: true });
    for (const [name, body] of Object.entries(STUBS)) {
      fs.writeFileSync(at("bin", name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
    }
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", at("remote.git")]);
    execFileSync("git", ["init", "-q", "-b", "main", work]);
    git(work, "remote", "add", "origin", at("remote.git"));
    commit({ "app.txt": "one" });
    execFileSync("git", ["clone", "-q", at("remote.git"), at("opt/ahmadshoraka-portfolio")]);
    git(at("opt/ahmadshoraka-portfolio"), "remote", "set-url", "origin", `${URL}.git`);
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  test("deploys main once, then only when it changes", () => {
    const one = git(work, "rev-parse", "HEAD");
    assert.equal(deploy().status, 0);
    assert.equal(served(), one);
    assert.match(deploy().log, /already serving/);
    assert.equal(builds(), 1);

    const two = commit({ "app.txt": "two" });
    const three = (deploy(), commit({ "app.txt": "three" }));
    assert.equal(deploy().status, 0);
    assert.equal(served(), three);
    assert.deepEqual(releases().sort(), [two, three].sort(), "keeps one version to go back to");
    assert.equal(fs.readFileSync(at("var/lib/vorood/deployed-sha"), "utf8").trim(), three);
  });

  test("a failed install is tried again, with the old version still running", () => {
    deploy();
    const one = served();
    const two = commit({ "app.txt": "two" });
    fs.writeFileSync(at("npm-ci-fails"), "");
    const failed = deploy();
    assert.equal(failed.status, 1);
    assert.match(failed.log, /npm ci failed/);
    assert.equal(served(), one);
    assert.deepEqual(releases(), [one]);

    // The connection is back, but the next poll is only a minute later.
    fs.rmSync(at("npm-ci-fails"));
    const waiting = deploy();
    assert.equal(waiting.status, 0);
    assert.match(waiting.log, /failed 1 time\(s\).*next try in/);
    assert.equal(served(), one);
    wait(5);
    assert.equal(deploy().status, 0);
    assert.equal(served(), two);
    assert.ok(!fs.existsSync(at("var/lib/vorood/failed-deploy")));
  });

  test("a commit that cannot be built is tried less and less often", () => {
    deploy();
    commit({ "app.txt": "unbuildable" });
    assert.match(deploy().log, /build failed/);
    wait(5);
    assert.match(deploy().log, /build failed/);
    wait(6);
    assert.match(deploy().log, /failed 2 time/);
    assert.equal(builds(), 3);
    assert.match(deploy("--force").log, /build failed/);

    const fixed = commit({ "app.txt": "fixed" });
    assert.equal(deploy().status, 0, "a new commit does not wait");
    assert.equal(served(), fixed);
  });

  test("a version that does not answer is taken back", () => {
    deploy();
    const one = served();
    commit({ "app.txt": "broken" });
    const result = deploy();
    assert.equal(result.status, 1);
    assert.match(result.log, new RegExp(`went back to ${one}`));
    assert.equal(served(), one);
    assert.deepEqual(releases(), [one]);
  });

  test("a stopped app is started again without a new build", () => {
    deploy();
    fs.writeFileSync(at("running"), "");
    assert.match(deploy().log, /back up/);
    assert.equal(builds(), 1);
  });

  test("nothing happens while a backup runs", async () => {
    const backup = spawn("flock", [at("run/vorood-autodeploy.lock"), "sh", "-c", "echo locked; read _"]);
    await once(backup.stdout, "data");
    const result = deploy();
    backup.stdin.end();
    await once(backup, "close");
    assert.equal(result.status, 0);
    assert.match(result.log, /skip/);
    assert.ok(!fs.existsSync(at("running")));
  });

  test("another repository is refused", () => {
    git(at("opt/ahmadshoraka-portfolio"), "remote", "set-url", "origin", "https://github.com/a/b");
    const result = deploy();
    assert.equal(result.status, 1);
    assert.match(result.log, /unexpected remote/);
  });

  describe("with accounts on", { skip: skipWithoutDatabase }, () => {
    let database: TestDatabase;
    let key: ReturnType<typeof createGpgKey>;
    const backups = () => {
      const dir = at("var/backups/vorood");
      return fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith(".gpg")) : [];
    };

    beforeEach(async () => {
      database = await createTestDatabase({ migrated: false });
      key = createGpgKey(root);
      fs.copyFileSync(key.publicKey, at("etc/vorood/backup-key.asc"));
      fs.writeFileSync(at("etc/vorood/vorood.env"), `VOROOD_AUTH=on\nDATABASE_URL=${database.url}\n`);
      for (const dir of ["scripts/db", "db"]) {
        fs.cpSync(path.join(APP, dir), path.join(work, "vorood", dir), { recursive: true });
      }
      commit({ "app.txt": "accounts" });
    });
    afterEach(async () => {
      key.stop();
      await database.drop();
    });

    test("backs up and migrates only when there is something to migrate", async () => {
      const first = deploy();
      assert.equal(first.status, 0, first.log);
      assert.deepEqual(await findPending(database.url), []);
      assert.equal(backups().length, 1);
      commit({ "app.txt": "no new tables" });
      assert.equal(deploy().status, 0);
      assert.equal(backups().length, 1);
    });

    test("without a backup key, the dump stays on this server", async () => {
      fs.rmSync(at("etc/vorood/backup-key.asc"));
      const script = at("usr/local/sbin/vorood-local-backup");
      fs.mkdirSync(path.dirname(script), { recursive: true });
      fs.writeFileSync(script, "#!/bin/bash\nexit 1\n", { mode: 0o755 });
      const noBackup = deploy();
      assert.match(noBackup.log, /nothing was migrated/);
      assert.equal((await findPending(database.url)).length > 0, true);

      const settings = connectionEnv(database.url);
      const variables = Object.entries({ ...settings, VOROOD_BACKUP_DATABASE: settings.PGDATABASE });
      const exports = variables.map(([name, value]) => `export ${name}='${value}'\n`).join("");
      const real = path.join(APP, "deploy/vorood-local-backup");
      fs.writeFileSync(script, `#!/bin/bash\n${exports}exec "${real}" "$@"\n`);
      const deployed = deploy("--force");
      assert.equal(deployed.status, 0, deployed.log);
      assert.deepEqual(await findPending(database.url), []);

      const dir = at("var/backups/vorood-local");
      const dumps = (kind: string) => fs.readdirSync(dir).filter((name) => name.startsWith(`vorood-${kind}`));
      assert.equal(dumps("before-deploy").length, 1);
      assert.equal(fs.statSync(dir).mode & 0o777, 0o700);

      for (let day = 1; day <= 9; day++) fs.writeFileSync(path.join(dir, `vorood-daily-2020-01-0${day}T000000Z.dump`), "");
      assert.equal(run("vorood-local-backup", ["daily"], Object.fromEntries(variables)).status, 0);
      const daily = dumps("daily").sort();
      assert.equal(daily.length, 7);
      const newest = path.join(dir, daily.at(-1)!);
      assert.equal(fs.statSync(newest).mode & 0o777, 0o600);
      const list = execFileSync("pg_restore", ["--list", newest], { encoding: "utf8" });
      assert.match(list, /TABLE DATA public diary_entries/);

      const broken = run("vorood-local-backup", ["daily"], { ...Object.fromEntries(variables), VOROOD_BACKUP_DATABASE: "missing" });
      assert.notEqual(broken.status, 0);
      assert.deepEqual(dumps("daily").sort(), daily, "a failed dump leaves the older ones alone");
    });

    test("a failed migration or backup keeps the old version running", () => {
      deploy();
      const one = served();
      commit({ "db/migrations/9999_bad.sql": "CREATE TABLE half_done (); SELECT nonsense;" });
      const result = deploy();
      assert.equal(result.status, 1);
      assert.match(result.log, /9999_bad.sql failed and was rolled back/);
      assert.equal(served(), one);

      fs.writeFileSync(at("etc/vorood/backup-key.asc"), "not a key");
      const noBackup = deploy("--force");
      assert.match(noBackup.log, /nothing was migrated/);
      assert.doesNotMatch(noBackup.log, /rolled back/);
      assert.equal(served(), one);
    });
  });
});
