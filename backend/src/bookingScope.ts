// Bookings still in progress. Apps poll just these with ?scope=open and load
// the full history less often, so polls stay small however much history builds up.
export const OPEN_BOOKING_STATUSES = [
  'pending',
  'assigned',
  'confirmed',
  'pickedUp',
  'picked_up',
  'inTransit',
  'in_transit',
  'outForDelivery',
];

/**
 * Bookings whose client should see the driver's position. One truck carries
 * several clients' vehicles, so a location ping belongs to all of them, not
 * only the stop being navigated to. 'pending' is excluded: no driver is on it.
 */
export const TRACKABLE_BOOKING_STATUSES = [
  'assigned',
  'confirmed',
  'pickedUp',
  'picked_up',
  'inTransit',
  'in_transit',
  'outForDelivery',
  'out_for_delivery',
];
