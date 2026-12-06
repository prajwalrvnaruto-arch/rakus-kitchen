import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  generateInvoicePDF,
  formatInvoiceINR,
  amountInWordsINR,
} from "./invoiceGenerator";
import type { Order } from "@/types";

function makeSampleOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "doc-123",
    orderId: "RK-00042",
    customerId: "uid-1",
    customerName: "Ananya Rao",
    phone: "+91 98765 43210",
    deliveryAddress: "Flat 4B, Prestige Falcon City, Kanakapura Road, Bengaluru 560062",
    addressComponents: {
      lat: 12.885,
      lng: 77.56,
      doorAndBuilding: "Flat 4B, Tower 3, Prestige Falcon City",
      displayAddress: "Kanakapura Main Road, Konanakunte, Bengaluru, Karnataka 560062",
      landmark: "Opposite Forum Falcon City Mall",
      city: "Bengaluru",
      pincode: "560062",
      state: "Karnataka",
    },
    fulfillmentType: "delivery",
    mealSlot: "Lunch",
    mealDate: "2026-12-06",
    items: [
      {
        menuId: "biryani-chicken",
        name: "Nati Chicken Biryani",
        variant: "1 kg · Chicken",
        qty: 1,
        pricePerUnit: 800,
        lineTotal: 800,
      },
      {
        menuId: "chicken-kabab",
        name: "Nati Chicken Kabab",
        variant: "Half Plate",
        qty: 2,
        pricePerUnit: 220,
        lineTotal: 440,
      },
    ],
    itemTotal: 1240,
    packagingFee: 60,
    grandTotal: 1300,
    status: "Confirmed",
    statusHistory: [{ status: "Confirmed", at: 1796534400000 }],
    notes: "Medium spice please, extra raita if possible.",
    payment: {
      provider: "cashfree",
      cashfreeOrderId: "rk-uid1-1796534400",
      cfPaymentId: "cf_pay_987654321",
      amount: 1300,
      currency: "INR",
      status: "paid",
      createdAt: 1796534400000,
      paidAt: 1796534460000,
    },
    createdAt: 1796534400000,
    updatedAt: 1796534460000,
    ...overrides,
  };
}

describe("invoiceGenerator", () => {
  it("formats INR safely for PDF Type1 fonts", () => {
    expect(formatInvoiceINR(1300)).toBe("Rs. 1,300.00");
    expect(formatInvoiceINR(476.19)).toBe("Rs. 476.19");
    expect(formatInvoiceINR(0)).toBe("Rs. 0.00");
  });

  it("converts amounts to Indian English words", () => {
    expect(amountInWordsINR(1300)).toBe("Rupees One Thousand Three Hundred Only");
    expect(amountInWordsINR(125450)).toBe(
      "Rupees One Lakh Twenty Five Thousand Four Hundred Fifty Only"
    );
    expect(amountInWordsINR(0)).toBe("Rupees Zero Only");
  });

  it("generates a valid PDF buffer for a delivery order", async () => {
    const pdf = generateInvoicePDF(makeSampleOrder());
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(2000);
    if (process.env.INVOICE_PREVIEW_OUT) {
      const fs = await import("node:fs");
      fs.writeFileSync(process.env.INVOICE_PREVIEW_OUT, pdf);
    }
  });

  it("generates a valid PDF buffer for a pickup order without addressComponents", () => {
    const pdf = generateInvoicePDF(
      makeSampleOrder({
        fulfillmentType: "pickup",
        addressComponents: undefined,
        notes: undefined,
        payment: undefined,
      })
    );
    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("handles many line items across pages without throwing", () => {
    const manyItems = Array.from({ length: 28 }, (_, i) => ({
      menuId: `item-${i}`,
      name: `Nati Special Dish #${i + 1}`,
      variant: "Regular",
      qty: 1,
      pricePerUnit: 150,
      lineTotal: 150,
    }));
    const pdf = generateInvoicePDF(
      makeSampleOrder({
        items: manyItems,
        itemTotal: 4200,
        packagingFee: 200,
        grandTotal: 4400,
      })
    );
    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});
