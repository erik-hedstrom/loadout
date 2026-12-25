// SAMPLE client. In the pretend "before" state, these four settings lived in
// localStorage, shared by everyone using the same browser. They now come from
// the server with the signed-in user and are held in memory only.
let current = null;

// Call with the JSON body of POST /api/login or GET /api/session.
export function loadFromSession(body) {
  current = { ...body.preferences };
  return current;
}

export async function updateSettings(patch, fetchFn = fetch) {
  const res = await fetchFn('/api/me/preferences', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`Could not save settings (${res.status})`);
  current = (await res.json()).preferences;
  return current;
}

export const getSettings = () => current;

// Call on sign-out so the next user never sees the previous user's values.
export function clearSettings() {
  current = null;
}
