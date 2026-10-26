// /api/admin/<name> in one function (vercel.json routes them here with ?r=<name>); every handler checks the admin itself.
import { dispatcher } from '../lib/handlers/dispatch.mjs';
import content from '../lib/handlers/admin-content.mjs';
import versions from '../lib/handlers/admin-versions.mjs';
import restore from '../lib/handlers/admin-restore.mjs';
import messages from '../lib/handlers/admin-messages.mjs';
import stats from '../lib/handlers/admin-stats.mjs';
import visitors from '../lib/handlers/admin-visitors.mjs';
import purge from '../lib/handlers/admin-purge.mjs';
import exportData from '../lib/handlers/admin-export.mjs';
import diagnostics from '../lib/handlers/admin-diagnostics.mjs';

export default dispatcher({ content, versions, restore, messages, stats, visitors, purge, export: exportData, diagnostics });
