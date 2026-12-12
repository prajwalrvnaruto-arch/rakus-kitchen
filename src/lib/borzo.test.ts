import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBorzoOrder, verifyBorzoWebhookSignature } from "./borzo";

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

describe("createBorzoOrder", () => {
  const originalKey = process.env.BORZO_API_KEY;
  afterEach(() => {
    process.env.BORZO_API_KEY = originalKey;
    vi.unstubAllGlobals();
  });

  it("configures cash delivery fee collection at the customer drop point", async () => {
    process.env.BORZO_API_KEY = "test-borzo-key";
    let capturedBody: Record<string, unknown> | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        capturedBody = JSON.parse(String(init?.body ?? "{}"));
        return new Response(
          JSON.stringify({
            is_successful: true,
            order: {
              order_id: 12345,
              delivery_fee_amount: "85.00",
              points: [{}, { tracking_url: "https://borzodelivery.com/track/123" }],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    const res = await createBorzoOrder({
      orderId: "RK-00099",
      customerName: "Ananya",
      customerPhone: "9876543210",
      dropAddress: "JP Nagar, Bengaluru",
    });

    expect(res.carrierOrderId).toBe("12345");
    expect(capturedBody?.payment_method).toBe("cash");
    const points = capturedBody?.points as Array<Record<string, unknown>>;
    expect(points[0]?.is_order_payment_here).toBe(false);
    expect(points[1]?.is_order_payment_here).toBe(true);
  });
});
