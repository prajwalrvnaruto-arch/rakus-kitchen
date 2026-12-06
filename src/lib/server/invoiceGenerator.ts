import "server-only";
import fs from "node:fs";
import path from "node:path";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Order } from "@/types";
import { BUSINESS } from "@/lib/config";
import { getOrderGSTBreakdown } from "@/lib/gst";

// Warm Nati-style brand palette (matches tailwind.config.ts)
const PALETTE = {
  chili: [180, 55, 30] as [number, number, number], // #B4371E
  chiliDark: [143, 42, 21] as [number, number, number], // #8F2A15
  turmeric: [233, 163, 25] as [number, number, number], // #E9A319
  turmerick: [192, 127, 8] as [number, number, number], // #C07F08
  cream: [250, 243, 228] as [number, number, number], // #FAF3E4
  creamSoft: [253, 250, 243] as [number, number, number], // #FDFAF3
  creamDark: [242, 230, 204] as [number, number, number], // #F2E6CC
  ink: [43, 42, 36] as [number, number, number], // #2B2A24
  soft: [107, 98, 80] as [number, number, number], // #6B6250
  line: [217, 205, 178] as [number, number, number], // #D9CDB2
  ok: [62, 122, 78] as [number, number, number], // #3E7A4E
  white: [255, 255, 255] as [number, number, number],
};

let cachedLogoDataUri: string | null | undefined;

function getLogoDataUri(): string | null {
  if (cachedLogoDataUri !== undefined) return cachedLogoDataUri;
  try {
    const logoPath = path.join(process.cwd(), "public", "images", "brand", "logo.jpg");
    const buf = fs.readFileSync(logoPath);
    cachedLogoDataUri = `data:image/jpeg;base64,${buf.toString("base64")}`;
  } catch {
    cachedLogoDataUri = null;
  }
  return cachedLogoDataUri;
}

/**
 * Format currency for PDF Type1 Helvetica (which does not support the U+20B9 ₹ glyph).
 * Uses `Rs.` with Indian comma grouping and 2 decimal places for GST precision.
 */
export function formatInvoiceINR(amount: number, decimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${safe.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/**
 * Convert a rupee amount into Indian English words (e.g. "Rupees Four Hundred Fifty Only").
 */
export function amountInWordsINR(amount: number): string {
  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  if (rounded <= 0) return "Rupees Zero Only";

  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
  ];

  const twoDigits = (n: number): string => {
    if (n === 0) return "";
    if (n < 20) return ones[n];
    const t = Math.floor(n / 10);
    const o = n % 10;
    return o ? `${tens[t]} ${ones[o]}` : tens[t];
  };

  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    const parts: string[] = [];
    if (h > 0) parts.push(`${ones[h]} Hundred`);
    if (rem > 0) parts.push(twoDigits(rem));
    return parts.join(" ");
  };

  const parts: string[] = [];
  let n = rounded;

  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  if (crore > 0) parts.push(`${threeDigits(crore)} Crore`);

  const lakh = Math.floor(n / 100000);
  n %= 100000;
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);

  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);

  if (n > 0) parts.push(threeDigits(n));

  return `Rupees ${parts.join(" ")} Only`;
}

function toEpochMs(ts: unknown): number {
  if (typeof ts === "number" && Number.isFinite(ts)) return ts;
  if (ts && typeof ts === "object" && "_seconds" in ts) {
    const sec = (ts as { _seconds?: unknown })._seconds;
    if (typeof sec === "number") return sec * 1000;
  }
  return Date.now();
}

function formatDateIN(ms: number): { date: string; time: string; dateTime: string } {
  const d = new Date(ms);
  const date = d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  const time = d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
  return { date, time, dateTime: `${date}, ${time}` };
}

function buildAddressLines(order: Order): string[] {
  if (order.fulfillmentType === "pickup") {
    return ["Self Pickup from Kitchen", BUSINESS.kitchenAddress];
  }

  const lines: string[] = [];
  if (order.addressComponents) {
    const { doorAndBuilding, displayAddress, landmark } = order.addressComponents;
    if (doorAndBuilding?.trim()) lines.push(doorAndBuilding.trim());
    if (displayAddress?.trim()) lines.push(displayAddress.trim());
    if (landmark?.trim()) lines.push(`Landmark: ${landmark.trim()}`);
  } else if (order.deliveryAddress?.trim()) {
    lines.push(order.deliveryAddress.trim());
  }

  return lines.length > 0 ? lines : ["Delivery address not specified"];
}

/**
 * Generate a GST-compliant, brand-aligned invoice PDF for an order.
 * Returns the PDF as a Buffer for server-side API responses.
 */
export function generateInvoicePDF(order: Order): Buffer {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // 1. Top dual-tone brand accent stripe
  doc.setFillColor(...PALETTE.chili);
  doc.rect(0, 0, pageWidth, 3.5, "F");
  doc.setFillColor(...PALETTE.turmeric);
  doc.rect(0, 3.5, pageWidth, 1, "F");

  // 2. Header Zone — Brand Logo + Info (Left) & TAX INVOICE Meta (Right)
  const headerTop = 11;
  const logoUri = getLogoDataUri();
  let leftY = headerTop;

  if (logoUri) {
    // logo.jpg is 1200x800 (3:2 ratio) with built-in padding; nudge left so "R" aligns with margin
    doc.addImage(logoUri, "JPEG", margin - 7.5, headerTop - 4, 42, 28);
    leftY = headerTop + 24;
  } else {
    doc.setFont("times", "bold");
    doc.setFontSize(22);
    doc.setTextColor(...PALETTE.chili);
    doc.text(BUSINESS.name, margin, headerTop + 6);
    leftY = headerTop + 11;
  }

  doc.setFont("helvetica", "italic");
  doc.setFontSize(8.5);
  doc.setTextColor(...PALETTE.soft);
  doc.text(BUSINESS.tagline, margin, leftY);
  leftY += 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...PALETTE.ink);
  doc.text(BUSINESS.kitchenAddress, margin, leftY);
  leftY += 4;
  doc.text(
    `Phone: ${BUSINESS.phoneDisplay}  |  Web: rakuskitchen.com`,
    margin,
    leftY
  );
  leftY += 4;
  doc.setTextColor(...PALETTE.soft);
  doc.text(
    `FSSAI: ${BUSINESS.fssaiNumber}${BUSINESS.gstNumber ? `  |  GSTIN: ${BUSINESS.gstNumber}` : ""}`,
    margin,
    leftY
  );

  // Right side: TAX INVOICE + Invoice Number Pill + Date/Slot
  const rightX = pageWidth - margin;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...PALETTE.chili);
  doc.text("TAX INVOICE", rightX, headerTop + 4, { align: "right" });

  // Order ID Pill
  const invoiceNoText = order.orderId;
  doc.setFontSize(9.5);
  const pillWidth = Math.max(32, doc.getTextWidth(invoiceNoText) + 10);
  const pillX = rightX - pillWidth;
  const pillY = headerTop + 7.5;
  doc.setFillColor(...PALETTE.cream);
  doc.setDrawColor(...PALETTE.line);
  doc.setLineWidth(0.3);
  doc.roundedRect(pillX, pillY, pillWidth, 7, 1.5, 1.5, "FD");
  doc.setTextColor(...PALETTE.ink);
  doc.text(invoiceNoText, pillX + pillWidth / 2, pillY + 4.8, { align: "center" });

  const { date, time } = formatDateIN(toEpochMs(order.createdAt));
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...PALETTE.soft);
  doc.text(`Date: ${date}  ·  ${time}`, rightX, pillY + 12.5, { align: "right" });
  doc.text(
    `Meal Slot: ${order.mealSlot} (${order.mealDate})`,
    rightX,
    pillY + 17,
    { align: "right" }
  );
  doc.text(
    `Type: ${order.fulfillmentType === "pickup" ? "Self Pickup" : "Home Delivery"}`,
    rightX,
    pillY + 21.5,
    { align: "right" }
  );

  // Divider below header
  let y = Math.max(leftY, pillY + 23) + 5;
  doc.setDrawColor(...PALETTE.line);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // 3. Two-Column Info Cards (Billed To & Payment/Tax Details)
  const colGap = 6;
  const colWidth = (contentWidth - colGap) / 2;
  const leftCardX = margin;
  const rightCardX = margin + colWidth + colGap;

  // Pre-calculate wrapped address lines so card height adapts cleanly
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const rawAddressLines = buildAddressLines(order);
  const wrappedAddressLines: string[] = [];
  for (const line of rawAddressLines) {
    const split = doc.splitTextToSize(line, colWidth - 8) as string[];
    wrappedAddressLines.push(...split);
  }
  const maxAddrLines = Math.min(wrappedAddressLines.length, 5);
  const leftCardNeededHeight = 20 + maxAddrLines * 3.8;
  const cardHeight = Math.max(33, leftCardNeededHeight);

  // Left Card: Customer / Billed To
  doc.setFillColor(...PALETTE.creamSoft);
  doc.setDrawColor(...PALETTE.line);
  doc.setLineWidth(0.3);
  doc.roundedRect(leftCardX, y, colWidth, cardHeight, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...PALETTE.chili);
  doc.text("BILLED TO", leftCardX + 4, y + 5.5);

  doc.setFontSize(9.5);
  doc.setTextColor(...PALETTE.ink);
  doc.text(order.customerName || "Valued Customer", leftCardX + 4, y + 11);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...PALETTE.soft);
  doc.text(`Phone: ${order.phone}`, leftCardX + 4, y + 15.5);

  doc.setTextColor(...PALETTE.ink);
  let addrY = y + 20;
  for (let i = 0; i < maxAddrLines; i++) {
    doc.text(wrappedAddressLines[i], leftCardX + 4, addrY);
    addrY += 3.8;
  }

  // Right Card: Supply & Payment Details
  doc.setFillColor(...PALETTE.creamSoft);
  doc.setDrawColor(...PALETTE.line);
  doc.roundedRect(rightCardX, y, colWidth, cardHeight, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...PALETTE.chili);
  doc.text("SUPPLY & PAYMENT", rightCardX + 4, y + 5.5);

  // Payment status badge inside right card
  const isPaid = order.payment?.status === "paid";
  const isFailed = order.payment?.status === "failed";
  const isCancelled = order.status === "Cancelled";
  const statusLabel = isCancelled
    ? "CANCELLED"
    : isPaid
      ? "PAID"
      : isFailed
        ? "FAILED"
        : "PENDING";
  const badgeColor = isCancelled || isFailed
    ? PALETTE.chili
    : isPaid
      ? PALETTE.ok
      : PALETTE.turmerick;

  const badgeW = 20;
  doc.setFillColor(...badgeColor);
  doc.roundedRect(rightCardX + colWidth - badgeW - 4, y + 2.8, badgeW, 5.2, 1.2, 1.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...PALETTE.white);
  doc.text(statusLabel, rightCardX + colWidth - badgeW / 2 - 4, y + 6.4, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...PALETTE.ink);
  doc.text("Place of Supply: Karnataka (Code: 29)", rightCardX + 4, y + 11.5);
  doc.text("SAC: 996331 (Restaurant Service)", rightCardX + 4, y + 16);

  if (order.payment?.cfPaymentId || order.payment?.cashfreeOrderId) {
    const refId = order.payment.cfPaymentId || order.payment.cashfreeOrderId;
    doc.setTextColor(...PALETTE.soft);
    doc.text(`Txn Ref: ${refId}`, rightCardX + 4, y + 20.5);
  }
  if (order.payment?.paidAt) {
    const paidMeta = formatDateIN(toEpochMs(order.payment.paidAt));
    doc.setTextColor(...PALETTE.soft);
    doc.text(`Paid On: ${paidMeta.dateTime}`, rightCardX + 4, y + 25);
  }

  y += cardHeight + 7;

  // 4. Items Table
  const gst = getOrderGSTBreakdown(order);

  const tableRows = order.items.map((item, idx) => {
    const desc = item.variant ? `${item.name}\n${item.variant}` : item.name;
    return [
      String(idx + 1),
      desc,
      String(item.qty),
      formatInvoiceINR(item.pricePerUnit),
      formatInvoiceINR(item.lineTotal),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["#", "Item Description", "Qty", "Rate (Incl. GST)", "Amount"]],
    body: tableRows,
    theme: "plain",
    headStyles: {
      fillColor: PALETTE.chili,
      textColor: PALETTE.cream,
      fontStyle: "bold",
      fontSize: 8.5,
      cellPadding: { top: 3, bottom: 3, left: 3, right: 3 },
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: PALETTE.ink,
      cellPadding: { top: 3, bottom: 3, left: 3, right: 3 },
      lineColor: PALETTE.line,
      lineWidth: { bottom: 0.2 },
    },
    alternateRowStyles: {
      fillColor: PALETTE.creamSoft,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: "center", textColor: PALETTE.soft },
      1: { cellWidth: 88, halign: "left" },
      2: { cellWidth: 16, halign: "center" },
      3: { cellWidth: 34, halign: "right" },
      4: { cellWidth: 34, halign: "right", fontStyle: "bold" },
    },
    didParseCell(data) {
      if (data.section === "head") {
        if (data.column.index === 0 || data.column.index === 2) {
          data.cell.styles.halign = "center";
        } else if (data.column.index === 3 || data.column.index === 4) {
          data.cell.styles.halign = "right";
        }
      }
    },
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  // Ensure enough space for totals + footer; add page if needed
  const neededForSummaryAndFooter = 75;
  if (y + neededForSummaryAndFooter > pageHeight - 15) {
    doc.addPage();
    y = 18;
  }

  // 5. Summary & Tax Breakdown Zone (Left: Amount in Words & Notes | Right: Totals)
  const summaryStartY = y;
  const leftSummaryW = contentWidth - 82;

  // Amount in Words box
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...PALETTE.soft);
  doc.text("AMOUNT IN WORDS", margin, summaryStartY + 3);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...PALETTE.ink);
  const wordsLines = doc.splitTextToSize(amountInWordsINR(order.grandTotal), leftSummaryW - 4) as string[];
  let leftSumY = summaryStartY + 7.5;
  for (const wl of wordsLines) {
    doc.text(wl, margin, leftSumY);
    leftSumY += 4;
  }

  // Optional customer notes
  if (order.notes?.trim()) {
    leftSumY += 3;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...PALETTE.soft);
    doc.text("ORDER NOTES", margin, leftSumY);
    leftSumY += 4;
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8);
    doc.setTextColor(...PALETTE.ink);
    const noteLines = doc.splitTextToSize(order.notes.trim(), leftSummaryW - 4) as string[];
    for (const nl of noteLines.slice(0, 3)) {
      doc.text(nl, margin, leftSumY);
      leftSumY += 3.8;
    }
  }

  // GST compliance note
  leftSumY += 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(...PALETTE.soft);
  const taxNote = doc.splitTextToSize(
    "Prices are inclusive of 5% GST (2.5% CGST + 2.5% SGST) under SAC 996331.",
    leftSummaryW - 4
  ) as string[];
  for (const tn of taxNote) {
    doc.text(tn, margin, leftSumY);
    leftSumY += 3.4;
  }

  // Right Totals Card
  const totalsW = 76;
  const totalsX = pageWidth - margin - totalsW;
  const totalsPad = 4;
  const labelX = totalsX + totalsPad;
  const valX = totalsX + totalsW - totalsPad;

  const halfGst = Math.round((gst.gstAmount / 2) * 100) / 100;
  const otherHalfGst = Math.round((gst.gstAmount - halfGst) * 100) / 100;

  // Card background
  const totalsCardH = 44;
  doc.setFillColor(...PALETTE.creamSoft);
  doc.setDrawColor(...PALETTE.line);
  doc.setLineWidth(0.3);
  doc.roundedRect(totalsX, summaryStartY, totalsW, totalsCardH, 2, 2, "FD");

  let ty = summaryStartY + 6;
  const drawTotalRow = (label: string, value: string, bold = false, muted = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...(muted ? PALETTE.soft : PALETTE.ink));
    doc.text(label, labelX, ty);
    doc.text(value, valX, ty, { align: "right" });
    ty += 5;
  };

  drawTotalRow("Items Subtotal (excl. GST)", formatInvoiceINR(gst.itemTotalBeforeGST), false, true);
  drawTotalRow("Packaging Fee (excl. GST)", formatInvoiceINR(gst.packagingFeeBeforeGST), false, true);

  doc.setDrawColor(...PALETTE.line);
  doc.setLineWidth(0.2);
  doc.line(labelX, ty - 2, valX, ty - 2);
  ty += 1.5;

  drawTotalRow("Taxable Value", formatInvoiceINR(gst.subtotalBeforeGST), true, false);
  drawTotalRow(`CGST @ ${gst.gstRate / 2}%`, formatInvoiceINR(halfGst), false, true);
  drawTotalRow(`SGST @ ${gst.gstRate / 2}%`, formatInvoiceINR(otherHalfGst), false, true);

  // Grand Total highlight footer inside totals card
  const gtBoxY = summaryStartY + totalsCardH - 10;
  doc.setFillColor(...PALETTE.creamDark);
  doc.roundedRect(totalsX + 0.3, gtBoxY, totalsW - 0.6, 9.7, 1.5, 1.5, "F");
  // Re-stroke card border cleanly so rounded corners stay intact
  doc.setDrawColor(...PALETTE.line);
  doc.setLineWidth(0.3);
  doc.roundedRect(totalsX, summaryStartY, totalsW, totalsCardH, 2, 2, "S");
  // Bottom accent line inset to match rounded corners
  doc.setDrawColor(...PALETTE.chili);
  doc.setLineWidth(0.6);
  doc.line(totalsX + 1.5, summaryStartY + totalsCardH, totalsX + totalsW - 1.5, summaryStartY + totalsCardH);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...PALETTE.chiliDark);
  doc.text(isPaid ? "Total Paid" : "Grand Total", labelX, gtBoxY + 6.5);
  doc.text(formatInvoiceINR(order.grandTotal), valX, gtBoxY + 6.5, { align: "right" });

  // 6. Footer Zone (pinned to bottom of last page)
  const footerY = pageHeight - 22;
  doc.setDrawColor(...PALETTE.turmeric);
  doc.setLineWidth(0.5);
  doc.line(margin, footerY, pageWidth - margin, footerY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...PALETTE.chili);
  doc.text(
    `Thank you for ordering from ${BUSINESS.name}!`,
    pageWidth / 2,
    footerY + 5.5,
    { align: "center" }
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...PALETTE.soft);
  doc.text(
    `rakuskitchen.com  |  Instagram: @${BUSINESS.instagram}  |  ${BUSINESS.phoneDisplay}`,
    pageWidth / 2,
    footerY + 10,
    { align: "center" }
  );

  doc.setFontSize(6.5);
  doc.text(
    "This is a computer-generated tax invoice and does not require a physical signature.",
    pageWidth / 2,
    footerY + 14.5,
    { align: "center" }
  );

  return Buffer.from(doc.output("arraybuffer"));
}
