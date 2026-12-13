// Carpital Consult Admin API Client
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://carpitalconsult.com';

const TOKEN_KEY = 'fsl_admin_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

// Fired when the API refuses the stored token, so the app returns to sign-in
export const SESSION_EXPIRED_EVENT = 'admin-session-expired';

/** fetch() against the API with the admin's token attached. */
function apiFetch(path, options = {}) {
  const token = getToken();
  return fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...options.headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  }).then((res) => {
    if (res.status === 401 && token) {
      clearToken();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    return res;
  });
}

/** POST to the open sign-up/sign-in endpoints, throwing the server's message. */
async function authPost(path, body) {
  const res = await fetch(`${API_BASE_URL}/api/admin/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.code = data.code;
    throw err;
  }
  return data;
}

/** Whether the server offers admin sign-up right now. */
export async function fetchAuthConfig() {
  const res = await fetch(`${API_BASE_URL}/api/admin/auth/config`);
  if (!res.ok) return { signupEnabled: false };
  return res.json();
}

// Step one of each returns { challenge, purpose, sentTo }: a code was emailed
export const adminSignup = (details) => authPost('signup', details);
export const adminLogin = (email, password) => authPost('login', { email, password });
export const resendAdminCode = (challenge) => authPost('resend', { challenge });

/** Step two: the emailed code. Stores the session and returns the admin. */
export async function verifyAdminCode(challenge, code) {
  const { token, admin } = await authPost('verify', { challenge, code });
  setToken(token);
  return admin;
}

/** The signed-in admin, or null when the stored token is missing or refused. */
export async function fetchCurrentAdmin() {
  if (!getToken()) return null;
  const res = await apiFetch('/api/admin/auth/me');
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`Could not check your session (${res.status})`);
  return (await res.json()).admin;
}

// openOnly skips completed and cancelled bookings, for frequent polls
export async function fetchAdminBookings({ openOnly = false } = {}) {
  const res = await apiFetch(`/api/admin/bookings${openOnly ? '?scope=open' : ''}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to fetch bookings (${res.status})`);
  }
  return res.json();
}

// Pickup photos, voice note and signature for one booking; the bookings list
// leaves them out because they're most of its size
export async function fetchBookingMedia(bookingId) {
  const res = await apiFetch(`/api/admin/bookings/${bookingId}/media`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to fetch booking media (${res.status})`);
  }
  const m = await res.json();
  const signature = m.client_signature_url;
  return {
    clientSignatureBase64: signature
      ? (signature.startsWith('data:image') ? signature : `data:image/png;base64,${signature}`)
      : null,
    pickupConditionImages: Array.isArray(m.pickup_condition_images) ? m.pickup_condition_images : null,
    pickupConditionAudio: m.pickup_condition_audio,
    documents: Array.isArray(m.document_paths)
      ? m.document_paths
      : (typeof m.document_paths === 'string'
          ? (() => { try { return JSON.parse(m.document_paths); } catch { return []; } })()
          : []),
  };
}

/**
 * Downloads a booking's order document as a PDF — the same document the
 * client is emailed when dispatch raises the job. Fetched rather than linked
 * to, because the request needs the admin's token.
 */
export async function downloadOrderPdf(bookingId) {
  const res = await apiFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/order.pdf`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to download the order (${res.status})`);
  }
  const fileName =
    /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') || '')?.[1] || `order-${bookingId}.pdf`;
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Create a job by hand from the dashboard. Accepts the same fields the client
// app sends, plus the driver, the price and any payment already collected.
export async function createAdminBooking(job) {
  const res = await apiFetch(`/api/admin/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(job),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to create the job (${res.status})`);
  }
  return res.json();
}

// Registered clients, including those who have never booked
export async function fetchAdminClients() {
  const res = await apiFetch(`/api/admin/clients`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to fetch clients (${res.status})`);
  }
  return res.json();
}

/**
 * Address suggestions for what has been typed so far. Google bills the
 * suggestions and the place finally chosen as one lookup, so pass the same
 * `session` to searchAddresses and resolveAddress.
 */
export async function searchAddresses(query, session) {
  const params = new URLSearchParams({ q: query });
  if (session) params.set('session', session);
  const res = await apiFetch(`/api/admin/places?${params}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Address search is unavailable (${res.status})`);
  }
  return res.json();
}

/** Coordinates and full address of a suggestion the admin picked. */
export async function resolveAddress(placeId, session) {
  const params = new URLSearchParams();
  if (session) params.set('session', session);
  const res = await apiFetch(`/api/admin/places/${encodeURIComponent(placeId)}?${params}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Could not load that place (${res.status})`);
  }
  return res.json();
}

/** Uploads a document as a data URI and returns the URL it is served from. */
export async function uploadDocument(dataUri, fileName, folder = 'documents') {
  const res = await apiFetch(`/api/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file: dataUri, fileName, folder }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.url) {
    throw new Error(body.error || `Failed to upload ${fileName} (${res.status})`);
  }
  return body.url;
}

export async function fetchAdminDrivers() {
  const res = await apiFetch(`/api/admin/drivers`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to fetch drivers (${res.status})`);
  }
  return res.json();
}

export async function assignDriver(bookingId, driverId) {
  const res = await apiFetch(`/api/admin/assign-driver`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookingId, driverId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to assign driver (${res.status})`);
  }
  return res.json();
}

export async function updateBookingStatus(bookingId, status, extra = {}) {
  const res = await apiFetch(`/api/admin/bookings/${bookingId}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, ...extra }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to update status (${res.status})`);
  }
  return res.json();
}

export async function fetchPricing() {
  const res = await apiFetch(`/api/admin/pricing`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to fetch pricing (${res.status})`);
  }
  return res.json();
}

export async function savePricing(pricingList) {
  const res = await apiFetch(`/api/admin/pricing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(pricingList),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to save pricing (${res.status})`);
  }
  return res.json();
}

export async function fetchInsuranceSettings() {
  const res = await apiFetch(`/api/admin/settings/insurance`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to fetch insurance settings (${res.status})`);
  }
  return res.json();
}

export async function saveInsuranceSettings(insurancePercentage) {
  const res = await apiFetch(`/api/admin/settings/insurance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ insurance_percentage: insurancePercentage }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to save insurance settings (${res.status})`);
  }
  return res.json();
}

export async function fetchStats() {
  const res = await apiFetch(`/api/admin/stats`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to fetch stats (${res.status})`);
  }
  return res.json();
}

export async function fetchPartners() {
  const res = await apiFetch(`/api/admin/partners`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to fetch partners (${res.status})`);
  }
  return res.json();
}

export async function createPartner(partner) {
  const res = await apiFetch(`/api/admin/partners`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(partner),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to create partner (${res.status})`);
  }
  return res.json();
}

export async function updatePartner(id, changes) {
  const res = await apiFetch(`/api/admin/partners/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to update partner (${res.status})`);
  }
  return res.json();
}

export async function fetchPartnerDrivers(id) {
  const res = await apiFetch(`/api/admin/partners/${encodeURIComponent(id)}/drivers`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to fetch partner drivers (${res.status})`);
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// Expenses, expense categories and the fleet
// ---------------------------------------------------------------------------

/** JSON request to an admin route, throwing the server's message on failure. */
async function adminJson(path, { method = 'GET', body, what } = {}) {
  const res = await apiFetch(path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Failed ${what} (${res.status})`);
  return data;
}

/** Expenses, newest first. Filters: from, to (YYYY-MM-DD), booking_id, driver_id, fleet_vehicle_id. */
export function fetchExpenses(filters = {}) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
  return adminJson(`/api/admin/expenses${query ? `?${query}` : ''}`, { what: 'to load expenses' });
}
export const createExpense = (expense) =>
  adminJson('/api/admin/expenses', { method: 'POST', body: expense, what: 'to record the expense' });
export const updateExpense = (id, changes) =>
  adminJson(`/api/admin/expenses/${encodeURIComponent(id)}`, { method: 'PUT', body: changes, what: 'to update the expense' });
export const deleteExpense = (id) =>
  adminJson(`/api/admin/expenses/${encodeURIComponent(id)}`, { method: 'DELETE', what: 'to delete the expense' });
/** [{ driver_id, trip_total, count }]: trip money each driver has received */
export const fetchDriverExpenseTotals = () =>
  adminJson('/api/admin/expenses/by-driver', { what: 'to load driver allowances' });

export const fetchExpenseCategories = () =>
  adminJson('/api/admin/expense-categories', { what: 'to load expense categories' });
export const createExpenseCategory = (category) =>
  adminJson('/api/admin/expense-categories', { method: 'POST', body: category, what: 'to add the category' });
export const updateExpenseCategory = (id, changes) =>
  adminJson(`/api/admin/expense-categories/${encodeURIComponent(id)}`, { method: 'PUT', body: changes, what: 'to update the category' });

export const fetchFleet = () => adminJson('/api/admin/fleet', { what: 'to load the fleet' });
export const createFleetVehicle = (vehicle) =>
  adminJson('/api/admin/fleet', { method: 'POST', body: vehicle, what: 'to add the vehicle' });
export const updateFleetVehicle = (id, changes) =>
  adminJson(`/api/admin/fleet/${encodeURIComponent(id)}`, { method: 'PUT', body: changes, what: 'to update the vehicle' });
