// POST /api/dinner/admin/login. Tight rate limit: this is the one route a
// guess can get anything from.
import { dinnerRoute } from '@/lib/dinner/http';
import { adminLogin } from '@/lib/dinner/service';

export default dinnerRoute({ name: 'admin-login', rate: [5, 15 * 60 * 1000] }, (body, req, res) => adminLogin(req, res, body));
