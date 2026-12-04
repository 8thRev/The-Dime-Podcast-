// POST /api/dinner/admin/logout. Clears the session cookie.
import { dinnerRoute } from '@/lib/dinner/http';
import { adminLogout } from '@/lib/dinner/service';

export default dinnerRoute({ name: 'admin-logout', allowWhenDisabled: () => true }, (body, req, res) => adminLogout(res));
