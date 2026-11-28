import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { verifyBorzoWebhookSignature } from "./borzo";

const SECRET = "72A6DF67A19E530D16DBD56A6C574A5A2B589722";
const BODY = '{"event_type":"order_changed","order":{"order_id":1,"status":"active"}}';
const sign = (body: string, secret = SECRET) =>
  crypto.createHmac("sha256", secret).update(body).digest("hex");

describe("verifyBorzoWebhookSignature", () => {
  const original = process.env.BORZO_WEBHOOK_SECRET;
  afterEach(() => {
    process.env.BORZO_WEBHOOK_SECRET = original;
  });

  it("accepts a valid signature", () => {
    process.env.BORZO_WEBHOOK_SECRET = SECRET;
    expect(verifyBorzoWebhookSignature(BODY, sign(BODY))).toBe(true);
  });

  it("accepts a valid signature when the stored secret has a trailing newline", () => {
    process.env.BORZO_WEBHOOK_SECRET = `${SECRET}\n`;
    expect(verifyBorzoWebhookSignature(BODY, sign(BODY))).toBe(true);
  });

  it("rejects a tampered body", () => {
    process.env.BORZO_WEBHOOK_SECRET = SECRET;
    expect(verifyBorzoWebhookSignature(`${BODY} `, sign(BODY))).toBe(false);
  });

  it("rejects a signature made with a different secret", () => {
    process.env.BORZO_WEBHOOK_SECRET = SECRET;
    expect(verifyBorzoWebhookSignature(BODY, sign(BODY, "other"))).toBe(false);
  });

  it("rejects when the header or secret is missing", () => {
    process.env.BORZO_WEBHOOK_SECRET = SECRET;
    expect(verifyBorzoWebhookSignature(BODY, null)).toBe(false);
    process.env.BORZO_WEBHOOK_SECRET = "";
    expect(verifyBorzoWebhookSignature(BODY, sign(BODY))).toBe(false);
  });
});
