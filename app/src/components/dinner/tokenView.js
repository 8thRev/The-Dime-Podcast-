// src/components/dinner/tokenView.js
// getServerSideProps body shared by the four token pages. Server only: it is
// imported from getServerSideProps, which Next strips from the client bundle.
//
// getTokenView never throws for a bad token, but it does throw when the store
// itself is down or not configured. With the pilot live that is an outage, so
// the page says so with a 503. With the pilot switched off and no store at
// all (CI, preview builds) there is nobody whose link could work, so the
// honest answer is a 404, the same as every other gated page.

import { setPrivateHeaders } from './DinnerShell';
import { isDinnerEnabled, getTokenView } from '@/lib/dinner/service';

export async function tokenPageProps({ params, res }, purpose, { gated }) {
  setPrivateHeaders(res);
  if (gated && !isDinnerEnabled()) return { notFound: true };
  const token = String(params.token || '');
  try {
    const view = await getTokenView(purpose, token);
    return { props: { view, token: view.state === 'ok' ? token : null } };
  } catch (err) {
    if (!isDinnerEnabled()) return { notFound: true };
    // The purpose, never the token.
    console.error(`[dinner] ${purpose} page could not load: ${err?.message || err}`);
    res.statusCode = 503;
    return { props: { view: { state: 'unavailable' }, token: null } };
  }
}
