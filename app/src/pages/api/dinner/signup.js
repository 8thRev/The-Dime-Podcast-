// POST /api/dinner/signup. "Save me a seat": interest, not a commitment.
// Same 200 for a new or a known email so the form cannot be used to check
// who signed up. Contract: docs/table-for-six.md.
import { dinnerRoute } from '@/lib/dinner/http';
import { signup } from '@/lib/dinner/service';

export default dinnerRoute({ name: 'signup', rate: [8, 15 * 60 * 1000], honeypot: true }, (body) => signup(body));
