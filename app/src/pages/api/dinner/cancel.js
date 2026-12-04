// POST /api/dinner/cancel. Cancel a booked seat. Works with DINNER_ENABLED
// unset (rollback rule from #119).
import { dinnerRoute } from '@/lib/dinner/http';
import { cancelPlans } from '@/lib/dinner/service';

export default dinnerRoute({ name: 'cancel', rate: [30, 15 * 60 * 1000], allowWhenDisabled: () => true }, (body) => cancelPlans(body));
