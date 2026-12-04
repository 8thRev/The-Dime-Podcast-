// src/components/dinner/DinnerShell.js
// Page chrome for every guest-facing Table for Six page (docs/table-for-six.md).
//
// Public pages (/dinner, an event page, /dinner/joined, /dinner/privacy) get
// SeoHead like the rest of the site. Private pages (anything that carries a
// token in the URL) get a minimal head instead: no canonical, no og:url and
// no description, because each of those would repeat the token URL into a
// tag that link unfurlers and crawlers read. robots is noindex,nofollow, and
// the referrer is suppressed in both the header and a meta tag so a click on
// the menu or map link does not hand the token to the restaurant's site.
//
// eslint-disable-next-line no-restricted-imports
import Head from 'next/head';
import Header from '@/src/components/Header';
import Footer from '@/src/components/Footer';
import SeoHead from '@/src/components/SeoHead';
import Schema from '@/src/components/Schema';

const SITE_URL = 'https://www.dimepodcast.com';

// Used where no event is in hand (the privacy notice, a token nobody
// recognises). The show inbox, not a personal address.
export const DINNER_CONTACT_EMAIL = process.env.NEXT_PUBLIC_DINNER_SUPPORT_EMAIL || 'info@dimepodcast.com';

/**
 * Call first in getServerSideProps on every private page, before anything
 * can return notFound, so even the 404 carries the headers.
 */
export function setPrivateHeaders(res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
}

function PrivateHead({ title }) {
  return (
    <Head>
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{`${title} | Table for Six | The Dime`}</title>
      <meta name="robots" content="noindex,nofollow" />
      <meta name="referrer" content="no-referrer" />
    </Head>
  );
}

export default function DinnerShell({ title, description, path, isPrivate = false, noindex = false, children }) {
  // Public dinner pages carry a plain WebPage block: verify-site check 13
  // expects structured data on every HTML page it reads.
  const schema = isPrivate
    ? null
    : {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: title,
        url: `${SITE_URL}${path}`,
        description,
        isPartOf: { '@type': 'WebSite', name: 'The Dime Podcast', url: SITE_URL },
      };
  return (
    <>
      {isPrivate ? (
        <PrivateHead title={title} />
      ) : (
        <SeoHead title={title} description={description} path={path} noindex={noindex} />
      )}
      {schema && <Schema schema={schema} />}
      <Header />
      <main className="dn">{children}</main>
      <Footer />
    </>
  );
}
