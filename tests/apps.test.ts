import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";

process.env.NEXTAUTH_SECRET = "only-for-tests";
process.env.DATABASE_URL ??= "postgresql://nobody@localhost:1/none";
// Loaded after the settings above.
const sealing = () => import("../server/seal");
const telling = () => import("../server/tellApps");

test("a sealed secret opens again, and not when it was changed or the key is different", async () => {
  const { seal, unseal } = await sealing();
  const sealed = seal("a token");
  assert.notEqual(sealed, seal("a token"));
  assert.equal(unseal(sealed), "a token");
  assert.equal(unseal(sealed.slice(0, -2) + (sealed.endsWith("AA") ? "BB" : "AA")), null);
  assert.equal(unseal(""), null);
  process.env.NEXTAUTH_SECRET = "another";
  assert.equal(unseal(sealed), null);
  process.env.NEXTAUTH_SECRET = "only-for-tests";
});

test("messages only go to addresses on the internet", async () => {
  const { checkAddress, isPrivate } = await telling();
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::ffff:10.0.0.1", "fd00::1", "fe80::1", "64:ff9b::a00:1"]) assert.ok(isPrivate(ip), ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700::1111"]) assert.ok(!isPrivate(ip), ip);
  for (const url of ["http://crm.example.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://2130706433/x", "https://0x7f.1/x", "https://[::1]/x", "https://db.internal/x", "https://a:b@crm.example.com/", "ftp://crm.example.com", "crm"]) assert.ok(checkAddress(url), url);
  assert.equal(checkAddress("https://hooks.example.com/abc?x=1"), null);
});

test("the signature can be checked the way docs/API.md says", async () => {
  const { sign } = await telling();
  const header = sign("s3cret", 1700000000, '{"a":1}');
  const [t, v1] = header.split(",").map((p) => p.split("=")[1]);
  assert.equal(v1, crypto.createHmac("sha256", "s3cret").update(`${t}.{"a":1}`).digest("hex"));
});
