// Every request to the Google helper carries the signed-in person's Firebase ID token and the project id.
// The helper (version 5 and later) checks the token with Google and looks up the person's role on that project,
// so no shared secret has to sit in the project data. The old key fields are still sent so a helper that has not
// been updated yet keeps working; version 5 ignores them.
import { S } from './state.js';
export async function helperBody(action, extra) {
  let idToken = '';
  try { if (S.store && S.store.idToken) idToken = await S.store.idToken(); } catch (e) {}
  const h = S.ai || {};
  return JSON.stringify({ key: h.helperKey || '', adminKey: (S.aiAdmin || {}).adminKey || '', idToken, pid: (S.project && S.project.id) || '', action, ...(extra || {}) });
}
