// POST /api/logout -> 204, the aa_admin cookie is cleared and, when the presented session is valid,
// `admin:epoch` is incremented so every token signed before (including copies) stops working.
import { ADMIN_COOKIE, EPOCH_KEY, adminConfigured, checkCsrf, currentSession } from '../auth.mjs';
import { store } from '../store.mjs';
import { HttpError, handle, isHttps, noContent, requireMethod, setCookie } from '../http.mjs';

export default handle(async (req, res) => {
  requireMethod(req, ['POST']);
  if (!checkCsrf(req, res)) return;
  setCookie(res, ADMIN_COOKIE, '', { maxAge: 0, httpOnly: true, sameSite: 'Strict', secure: isHttps(req), path: '/' });
  // Only a valid session can revoke, so an anonymous caller cannot sign the admin out.
  if (adminConfigured(process.env) && (await currentSession(req, process.env, store))) {
    try {
      await store.incr(EPOCH_KEY);
    } catch {
      throw new HttpError(503, 'store_unavailable', 'The cookie was cleared but the session could not be revoked on the server. Try again.');
    }
  }
  noContent(res);
});
