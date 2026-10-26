// GET /api/session -> 200 { authenticated: true, expiresAt } or 401 { authenticated: false, error }; 503 when the admin is not configured.
import { ADMIN_NOT_CONFIGURED, adminConfigured, currentSession } from '../auth.mjs';
import { store } from '../store.mjs';
import { handle, json, requireMethod } from '../http.mjs';

export default handle(async (req, res) => {
  requireMethod(req, ['GET']);
  const env = process.env;
  if (!adminConfigured(env)) {
    return json(res, 503, { error: 'admin_not_configured', message: ADMIN_NOT_CONFIGURED, authenticated: false });
  }
  const session = await currentSession(req, env, store);
  if (!session) return json(res, 401, { error: 'unauthorized', message: 'Sign in required', authenticated: false });
  json(res, 200, { authenticated: true, expiresAt: session.exp });
});
