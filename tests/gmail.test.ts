import assert from "node:assert/strict";
import { test } from "node:test";
import { gmail, gmailLetter } from "../server/gmail";

const open = (letter: string) => {
  const [head, body] = letter.split("\r\n\r\n");
  const subject = [...head.replace(/\r\n /g, "").matchAll(/=\?UTF-8\?B\?(.*?)\?=/g)].map((m) => Buffer.from(m[1], "base64").toString()).join("");
  return { head, subject, html: Buffer.from(body, "base64").toString() };
};

test("a letter arrives as it was written, whatever is in it", () => {
  const subject = "Ngozi: “Draw the map” is due. É, ₦ and 🎉 too, and it goes on for quite a while after that";
  const html = `<p>${"Ẹ káàárọ̀ ".repeat(40)}</p>`;
  const letter = open(gmailLetter({ from: "4dx@gmail.com", to: "ngozi@acme.test", subject, html }));
  assert.equal(letter.subject, subject);
  assert.equal(letter.html, html);
  assert.ok(letter.head.split("\r\n").every((line) => line.length <= 78 && /^[\x20-\x7e]*$/.test(line)));
});

test("a task's name can't add people to an email", () => {
  const { head } = open(gmailLetter({ from: "a@b.c", to: "x@y.z\r\nBcc: spy@z.z", subject: "Hi\r\nBcc: spy@z.z", html: "" }));
  assert.ok(!/^bcc:/im.test(head));
});

test("too many emails is a wait, not a lost link", () => {
  assert.equal(gmail.passes?.(403, '{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}'), true);
  assert.equal(gmail.passes?.(403, '{"error":{"status":"PERMISSION_DENIED"}}'), false);
});
