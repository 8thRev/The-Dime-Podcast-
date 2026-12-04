// src/components/dinner/AdminHead.js
// The <head> for every private Table for Six page: the admin console and the
// feedback survey (docs/table-for-six.md, "Private page rules").
//
// SeoHead is the right component for every public page, but its `noindex`
// renders "noindex, follow", and these pages must not hand a crawler their
// token links either. They have no canonical, no Open Graph card and no
// description worth sharing, so this renders only what a private page needs.
// eslint-disable-next-line no-restricted-imports
import Head from 'next/head';

export default function AdminHead({ title }) {
  return (
    <Head>
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{`${title} | The Dime`}</title>
      <meta name="robots" content="noindex,nofollow" />
      <meta name="referrer" content="no-referrer" />
    </Head>
  );
}

// Called first in getServerSideProps on every private page. The headers have
// to be on the response even when the page then returns notFound or a login
// form, so this runs before anything else can return.
export function setPrivateHeaders(res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
}
