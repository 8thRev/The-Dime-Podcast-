// POST /api/dinner/feedback. The #120 survey. One response per guest;
// submitting again edits it until the link expires.
import { dinnerRoute } from '@/lib/dinner/http';
import { submitFeedback } from '@/lib/dinner/service';

export default dinnerRoute({ name: 'feedback', rate: [20, 15 * 60 * 1000] }, (body) => submitFeedback(body));
