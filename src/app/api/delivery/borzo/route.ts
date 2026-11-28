import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/server/requireAdmin";
import { createBorzoOrder } from "@/lib/borzo";
import { adminDb } from "@/lib/server/firebaseAdmin";

export async function POST(request: Request) {
  // Only a signed-in admin may book a delivery.
  // Without this, any caller could trigger a (billable) Borzo booking.
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await request.json()) as {
      orderId?: string;
      customerName?: string;
      customerPhone?: string;
      dropAddress?: string;
    };

    if (!body.orderId || !body.customerName || !body.customerPhone || !body.dropAddress) {
      return NextResponse.json(
        { error: "Missing required order parameters for Borzo delivery" },
        { status: 400 },
      );
    }

    // Refuse to book twice for the same order (double-click, two admins):
    // every booking is billable.
    const existing = await adminDb().collection("orders").where("orderId", "==", body.orderId).limit(1).get();
    if (existing.empty) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    const meta = existing.docs[0].data().deliveryMeta;
    if (meta?.carrierOrderId && !meta?.cancelledAt) {
      return NextResponse.json(
        { error: `Delivery already booked (Carrier Order #${meta.carrierOrderId})` },
        { status: 409 },
      );
    }

    const result = await createBorzoOrder({
      orderId: body.orderId,
      customerName: body.customerName,
      customerPhone: body.customerPhone,
      dropAddress: body.dropAddress,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("Borzo delivery booking error:", err);
    return NextResponse.json(
      { error: (err as Error).message || "Failed to book Borzo delivery" },
      { status: 500 },
    );
  }
}
