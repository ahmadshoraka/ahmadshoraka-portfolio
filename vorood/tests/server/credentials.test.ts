import assert from "node:assert/strict";
import { test } from "node:test";
import { findPasswordProblem, parseUsername } from "@/lib/server/credentials";
import { hashPassword, verifyPassword } from "@/lib/server/password-hash";
import { createRecoveryCode, hashRecoveryCode } from "@/lib/server/recovery-code.mjs";
import { clientAddress } from "@/lib/server/request";

test("usernames are normalised and look-alike letters are refused", () => {
  assert.equal(parseUsername(" Ahmad_1 "), "ahmad_1");
  assert.equal(parseUsername("ahmad۱۲"), "ahmad12");
  for (const typed of ["ab", "1ahmad", "احمد", "a".repeat(21), "ah mad", "аhmad", ""]) {
    assert.equal(parseUsername(typed), null, typed);
  }
});

test("easy passwords are refused with the reason", () => {
  const problem = (password: string) => findPasswordProblem(password, "ahmad");
  assert.equal(problem("short1234"), "password_short");
  assert.equal(problem("x7".repeat(101)), "password_long");
  for (const easy of [
    "1234567890",
    "۱۲۳۴۵۶۷۸۹۰",
    "qwertyuiop",
    "Password123",
    "aaaaaaaaaaaa",
    "09123456789",
    "+989123456789",
  ]) {
    assert.equal(problem(easy), "password_common", easy);
  }
  assert.equal(problem("Ahmad123456"), "password_is_username");
  assert.equal(problem("nan-o-panir-sabzi"), null);
  assert.equal(problem("نان و پنیر و سبزی"), null);
  assert.equal(findPasswordProblem("نان و پنیر و سبزی", null), null);
});

test("a password matches only its own hash, and equal passwords hash differently", async () => {
  const [first, second] = await Promise.all([
    hashPassword("nan-o-panir-sabzi"),
    hashPassword("nan-o-panir-sabzi"),
  ]);
  assert.notEqual(first, second);
  assert.match(first, /^scrypt\$32768\$8\$3\$/);
  assert.equal(await verifyPassword("nan-o-panir-sabzi", first), true);
  assert.equal(await verifyPassword("nan-o-panir-sabz", first), false);
  assert.equal(await verifyPassword("nan-o-panir-sabzi", null), false);
});

test("too many hashes at once are refused instead of filling the memory", async () => {
  const results = await Promise.allSettled(
    Array.from({ length: 30 }, () => hashPassword("nan-o-panir-sabzi")),
  );
  const refused = results.filter((result) => result.status === "rejected");
  assert.equal(refused.length, 30 - 2 - 20);
  assert.equal(refused[0].reason.code, "busy");
  await hashPassword("still works afterwards");
});

test("a recovery code survives being typed by hand", () => {
  const code = createRecoveryCode();
  assert.match(code, /^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/);
  assert.equal(hashRecoveryCode(` ${code.toLowerCase().replaceAll("-", " ")} `), hashRecoveryCode(code));
  assert.equal(hashRecoveryCode("O1l-۲"), hashRecoveryCode("0112"));
  assert.notEqual(hashRecoveryCode(createRecoveryCode()), hashRecoveryCode(code));
});

test("the client cannot choose the address that limits count", () => {
  const from = (forwarded: string) =>
    clientAddress(new Request("http://x/", { headers: { "x-forwarded-for": forwarded } }));
  assert.equal(from("1.1.1.1, 5.6.7.8"), "5.6.7.8");
  assert.equal(from("::ffff:5.6.7.8"), "5.6.7.8");
  assert.equal(from("2a01:5ec0:1:2:aaaa::1"), from("2a01:5ec0:1:2:bbbb:0:0:9"));
  assert.notEqual(from("2a01:5ec0:1:2::1"), from("2a01:5ec0:1:3::1"));
  assert.equal(clientAddress(new Request("http://x/")), "unknown");
});
