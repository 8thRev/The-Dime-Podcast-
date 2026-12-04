// POST /api/dinner/admin/action. Every admin change. Needs the session
// cookie and the CSRF token from requireAdmin(); a cross-site request has
// neither (SameSite=Strict) and a missing session answers 404.
import { dinnerRoute } from '@/lib/dinner/http';
import { adminAction } from '@/lib/dinner/service';

export default dinnerRoute({ name: 'admin-action', rate: [120, 60 * 1000] }, (body, req) => adminAction(req, body));
