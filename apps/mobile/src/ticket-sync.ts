import { ApiError, type Booking, type Ticket } from '@darb/shared';

export function networkUnavailable(state: { isConnected: boolean | null; isInternetReachable: boolean | null }) {
  return state.isConnected === false || state.isInternetReachable === false;
}

export function mayUseOfflineTicket(error: unknown) {
  return error instanceof TypeError || (error instanceof ApiError && error.status >= 500);
}

export function reconcileSavedTicket(ticket: Ticket, booking: Booking | undefined) {
  // The booking list is bounded. Omission alone does not prove revocation.
  if (!booking) return ticket;
  if (booking.ticket_id !== ticket.ticket_id || ['cancelled', 'expired'].includes(booking.status)) return null;
  return { ...ticket, ...booking };
}
