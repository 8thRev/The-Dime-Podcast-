// POST /api/dinner/manage. Edit preferences or withdraw. Withdrawal keeps
// working with DINNER_ENABLED unset: the #119 rollback rule is that turning
// the feature off never traps anyone in it.
import { dinnerRoute } from '@/lib/dinner/http';
import { manage } from '@/lib/dinner/service';

export default dinnerRoute(
  { name: 'manage', rate: [30, 15 * 60 * 1000], allowWhenDisabled: (body) => body.action === 'withdraw' },
  (body) => manage(body)
);
