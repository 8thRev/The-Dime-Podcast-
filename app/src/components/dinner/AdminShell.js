// src/components/dinner/AdminShell.js
// Page frame for the Table for Six admin console: the site header and footer,
// the private <head>, the title row and the mail mode banner, which sits on
// every admin page because it decides whether anything the operator does
// reaches a real inbox. Pages supply the .wrap (LAYOUT SHELL) themselves.

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Header from '@/src/components/Header';
import Footer from '@/src/components/Footer';
import AdminHead from './AdminHead';
import AdminLogin from './AdminLogin';
import s from './Admin.module.css';

const MAIL_COPY = {
  off: 'Nothing is sent. Jobs render and are stored so you can read them.',
  preview: 'Mail goes only to the preview inbox, never to guests.',
  live: 'Mail goes to real guests.',
};

export function AdminMailMode({ mode }) {
  const known = Boolean(MAIL_COPY[mode]);
  return (
    <div className={`${s.mailMode} ${s[`mailMode_${known ? mode : 'preview'}`]}`}>
      <span className={s.mailModeLabel}>Mail mode: {mode}</span>
      <span>{known ? MAIL_COPY[mode] : 'Unrecognised value for DINNER_MAIL_MODE. Check the environment before anything is scheduled.'}</span>
    </div>
  );
}

function LogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const logout = async () => {
    setPending(true);
    try {
      await fetch('/api/dinner/admin/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // The cookie expires on its own; reloading shows whichever state won.
    }
    router.replace('/dinner/admin');
    setPending(false);
  };
  return (
    <button type="button" className={`${s.btn} ${s.btnSmall}`} onClick={logout} disabled={pending}>
      {pending ? 'Signing out...' : 'Sign out'}
    </button>
  );
}

// The frame. Pages put their own <div className="wrap"> inside it, so
// check-layout.mjs can see the layout shell in the page source.
export default function AdminShell({ title, children }) {
  return (
    <>
      <AdminHead title={title} />
      <Header />
      <main className={s.root}>{children}</main>
      <Footer />
    </>
  );
}

// Title row plus the mail mode banner; first thing inside the page's .wrap.
export function AdminTitleBar({ title, eyebrow = 'Table for Six admin', meta, mailMode, signedIn = true, back, actions }) {
  return (
    <>
      <div className={s.head}>
        <div>
          {back && (
            <Link href={back.href} className="back-link">
              &larr; {back.label}
            </Link>
          )}
          <span className="eyebrow eyebrow--accent">{eyebrow}</span>
          <h1 className={s.title}>{title}</h1>
          {meta && <div className={`meta ${s.headMeta}`}>{meta}</div>}
        </div>
        {signedIn && (
          <div className={s.headActions}>
            {actions}
            <LogoutButton />
          </div>
        )}
      </div>
      {signedIn && mailMode && <AdminMailMode mode={mailMode} />}
    </>
  );
}

// The whole signed-out page, shared by every admin route.
export function AdminSignedOut() {
  return (
    <AdminShell title="Sign in">
      <div className="wrap">
        <AdminTitleBar title="Sign in" signedIn={false} />
        <AdminLogin />
      </div>
    </AdminShell>
  );
}
