// src/components/dinner/AdminServer.js
// Server-only: the shared getServerSideProps preamble for admin pages. Import
// it only from getServerSideProps so Next strips it, and @/lib/dinner/service
// with it, from the client bundle.

import { isDinnerEnabled, requireAdmin } from '@/lib/dinner/service';
import { setPrivateHeaders } from './AdminHead';

// The contract's AdminEvent has no mail mode field, so this mirrors the
// effective-mode rule in lib/dinner/mailer.js mailMode(): live only in
// production, preview only with a preview inbox set, otherwise off. The
// banner shows what will actually happen, not what the variable says.
// Replace with a service export if one is added to the contract.
export function mailMode() {
  const mode = String(process.env.DINNER_MAIL_MODE || 'off').trim().toLowerCase();
  const preview = process.env.DINNER_PREVIEW_TO ? 'preview' : 'off';
  if (mode === 'live') return process.env.VERCEL_ENV === 'production' ? 'live' : preview;
  if (mode === 'preview') return preview;
  return 'off';
}

// Runs the private headers, the feature gate and the admin check. `load`
// receives the csrf token and returns extra props, or { notFound: true }.
export async function adminPageProps(ctx, load) {
  setPrivateHeaders(ctx.res);
  if (!isDinnerEnabled()) return { notFound: true };
  const auth = await requireAdmin(ctx.req, ctx.res);
  if (!auth || !auth.ok) {
    return { props: { signedIn: false, csrf: '', mailMode: null } };
  }
  const extra = load ? await load(auth.csrf) : {};
  if (extra && extra.notFound) return { notFound: true };
  return { props: { signedIn: true, csrf: auth.csrf, mailMode: mailMode(), ...extra } };
}
