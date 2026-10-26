// /api/login, /api/logout and /api/session in one function (vercel.json routes them here with ?r=<name>).
// One function per endpoint would exceed the 12 functions of a Vercel Hobby deployment.
import { dispatcher } from '../lib/handlers/dispatch.mjs';
import login from '../lib/handlers/login.mjs';
import logout from '../lib/handlers/logout.mjs';
import session from '../lib/handlers/session.mjs';

export default dispatcher({ login, logout, session });
