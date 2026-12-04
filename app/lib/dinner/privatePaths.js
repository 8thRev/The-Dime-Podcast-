// lib/dinner/privatePaths.js
// Table for Six pages that carry a per-guest token in the URL, plus the admin.
// A token URL is a bearer credential: anyone holding it can RSVP, cancel or
// read a guest's offer. So none of these may reach an analytics vendor, not as
// a page_view, not as an enhanced measurement event, not as a Web Vitals beacon.
// _app.js reads this list to switch GA and Vercel Analytics off on them.
//
// Matches both the route pattern (router.pathname, '/dinner/offer/[token]')
// and a concrete URL (router.asPath, '/dinner/offer/abc?x=1').

export const PRIVATE_DINNER_PATHS = [
  '/dinner/verify',
  '/dinner/manage',
  '/dinner/offer',
  '/dinner/plans',
  '/dinner/feedback',
  '/dinner/admin',
];

export function isPrivateDinnerPath(pathname) {
  if (typeof pathname !== 'string') return false;
  let path = pathname.split('#')[0].split('?')[0];
  // A full URL (Vercel Analytics hands beforeSend an absolute one).
  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname;
    } catch {
      return false;
    }
  }
  path = path.toLowerCase().replace(/\/+$/, '');
  return PRIVATE_DINNER_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
}
