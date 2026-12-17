import "server-only";

import { loadBookingContext } from "@/server/booking/offer";
import type { ShopId } from "@/server/db/shop-id";
import { publicRead } from "@/server/protection/public-reads";

/**
 * True when the shop takes online bookings (agenda configured with at least one
 * bookable service). Home page only: a busy or failing read hides the button.
 */
export async function isBookingOpen(shopId: ShopId): Promise<boolean> {
  try {
    const context = await publicRead(shopId, () => loadBookingContext(shopId, false));
    return context !== null && context.offers.length > 0;
  } catch {
    return false;
  }
}
