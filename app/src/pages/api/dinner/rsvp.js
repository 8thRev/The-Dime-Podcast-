// POST /api/dinner/rsvp. Accept or decline a proposed seat. Capacity-safe
// and idempotent: a repeated accept returns the same offer.
import { dinnerRoute } from '@/lib/dinner/http';
import { rsvp } from '@/lib/dinner/service';

export default dinnerRoute({ name: 'rsvp', rate: [30, 15 * 60 * 1000] }, (body) => rsvp(body));
