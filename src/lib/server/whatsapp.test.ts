import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("server-only", () => ({}));

import { sendWhatsAppOtp, WhatsAppSendError } from "./whatsapp";

describe("sendWhatsAppOtp", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("NODE_ENV", "production");
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      WHATSAPP_ACCESS_TOKEN: "test-token",
      WHATSAPP_PHONE_NUMBER_ID: "1401336009739448",
      WHATSAPP_GRAPH_API_VERSION: "v21.0",
    };
    delete process.env.WHATSAPP_OTP_TEMPLATE_NAME;
    delete process.env.WHATSAPP_OTP_TEMPLATE_LANG;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    process.env = originalEnv;
    globalThis.fetch = originalFetch;
  });

  it("sends login_otp template with language code 'en' and OTP body+button params", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ messages: [{ id: "wamid.123" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await sendWhatsAppOtp("9876543211", "482910", "9876543211");

    expect(result).toEqual({ success: true, wamid: "wamid.123", simulated: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://graph.facebook.com/v21.0/1401336009739448/messages");
    const body = JSON.parse(init.body as string);
    expect(body.to).toBe("919876543211");
    expect(body.template.name).toBe("login_otp");
    expect(body.template.language.code).toBe("en");
    expect(body.template.components).toEqual([
      { type: "body", parameters: [{ type: "text", text: "482910" }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "482910" }] },
    ]);
  });

  it("fails closed in production when credentials are missing (never simulates or logs OTP)", async () => {
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(sendWhatsAppOtp("9876543211", "482910", "9876543211")).rejects.toMatchObject({
      configError: true,
      retryable: false,
    });

    const allLogs = [...errorSpy.mock.calls, ...warnSpy.mock.calls].flat().join(" ");
    expect(allLogs).not.toContain("482910");
  });

  it("simulates with masked phone in non-production when credentials are missing", async () => {
    vi.stubEnv("NODE_ENV", "test");
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await sendWhatsAppOtp("9876543211", "482910", "9876543211");

    expect(result).toEqual({ success: true, simulated: true });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const logged = String(warnSpy.mock.calls[0]![0]);
    expect(logged).toContain("******3211");
    expect(logged).not.toContain("9876543211");
  });

  it("flags 131026 as noWhatsApp and 132001 as configError without retrying", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: 131026, message: "Undeliverable" } }), { status: 400 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: 132001, message: "Template missing" } }), { status: 400 }),
      ) as unknown as typeof fetch;

    await expect(sendWhatsAppOtp("9876543211", "482910", "9876543211")).rejects.toMatchObject({
      noWhatsApp: true,
      configError: false,
      retryable: false,
    });

    await expect(sendWhatsAppOtp("9876543211", "482910", "9876543211")).rejects.toMatchObject({
      noWhatsApp: false,
      configError: true,
      retryable: false,
    });
  });

  it("retries once on network error and succeeds on second attempt", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ messages: [{ id: "wamid.retry" }] }), { status: 200 }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await sendWhatsAppOtp("9876543211", "482910", "9876543211");

    expect(result).toEqual({ success: true, wamid: "wamid.retry", simulated: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws WhatsAppSendError when WHATSAPP_GRAPH_API_VERSION is missing", async () => {
    delete process.env.WHATSAPP_GRAPH_API_VERSION;

    await expect(sendWhatsAppOtp("9876543211", "482910", "9876543211")).rejects.toBeInstanceOf(
      WhatsAppSendError,
    );
  });
});
