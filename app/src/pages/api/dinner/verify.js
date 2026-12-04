// POST /api/dinner/verify. Confirms the email. Not an RSVP.
import { dinnerRoute } from '@/lib/dinner/http';
import { verify } from '@/lib/dinner/service';

export default dinnerRoute({ name: 'verify', rate: [30, 15 * 60 * 1000] }, (body) => verify(body));
