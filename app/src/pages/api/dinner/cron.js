// GET /api/dinner/cron. Vercel Cron, every 15 minutes (app/vercel.json),
// sends Authorization: Bearer $CRON_SECRET. Plans every event's jobs, then
// runs what is due. Safe to call twice: jobs are leased and deduplicated.
import { privateHeaders } from '@/lib/dinner/http';
import { isDinnerEnabled, runCron } from '@/lib/dinner/service';
import { safeEqual } from '@/lib/dinner/tokens';

export default async function handler(req, res) {
  privateHeaders(res);
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!isDinnerEnabled()) return res.status(404).json({ error: 'Not found' });
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.authorization || '', `Bearer ${secret}`)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    return res.status(200).json(await runCron());
  } catch (err) {
    console.error('[dinner:cron] failed:', err?.code || err?.name || 'error');
    return res.status(503).json({ error: 'Scheduler unavailable' });
  }
}
