// /dinner/feedback/<token>: the next-morning survey for Table for Six (#120).
// Reached only from the feedback email. Private page rules apply (see
// docs/table-for-six.md): no-store, no-referrer, noindex,nofollow, no
// analytics, and state changes only by POST from the form.

import { useState } from 'react';
import Header from '@/src/components/Header';
import Footer from '@/src/components/Footer';
import AdminHead, { setPrivateHeaders } from '@/src/components/dinner/AdminHead';
import SurveyForm from '@/src/components/dinner/SurveyForm';
import { formatInZone } from '@/src/components/dinner/AdminTime';
import { getTokenView, isDinnerEnabled } from '@/lib/dinner/service';
import s from '@/src/components/dinner/Survey.module.css';

export async function getServerSideProps({ params, res }) {
  setPrivateHeaders(res);
  if (!isDinnerEnabled()) return { notFound: true };
  const token = String(params.token || '');
  const view = await getTokenView('feedback', token);

  if (!view || view.state === 'invalid') return { props: { state: 'invalid' } };
  if (view.state === 'expired') {
    return { props: { state: 'expired', eventName: view.eventName || null, supportEmail: view.supportEmail || null } };
  }

  const { event, feedback } = view;
  // Decided here, once, so the server and browser renders agree.
  const canEdit = Boolean(feedback.editableUntil) && Date.now() < new Date(feedback.editableUntil).getTime();
  return {
    props: {
      state: 'ok',
      token,
      eventName: event.name,
      supportEmail: event.supportEmail,
      submitted: Boolean(feedback.submitted),
      answers: feedback.answers || null,
      canEdit,
      editableUntilText: feedback.editableUntil ? formatInZone(feedback.editableUntil, event.timezone) : null,
    },
  };
}

function Thanks({ attended }) {
  return (
    <div className={s.thanks}>
      {attended === 'no' ? (
        <p>Thanks for letting me know. Plans change at these shows. Hope we get you at a table next time.</p>
      ) : (
        <p>Thanks. Good or bad, this is exactly what I needed to know. Appreciate you giving it a shot.</p>
      )}
      <p className={s.sign}>Bryan / The Dime</p>
    </div>
  );
}

function Closed({ eventName, supportEmail, expired }) {
  return (
    <>
      <span className="eyebrow eyebrow--accent">Table for Six</span>
      <h1 className={s.title}>{expired ? 'This survey has closed' : 'This link does not work'}</h1>
      <p className={s.lede}>
        {expired
          ? `Thanks for being part of ${eventName || 'the dinner'}. Feedback for it is no longer being collected.`
          : 'It may have been cut off when it was copied. Open it again from the email we sent you.'}
      </p>
      {supportEmail && (
        <p className={s.note}>
          Something to tell us anyway? Write to <a href={`mailto:${supportEmail}`}>{supportEmail}</a>.
        </p>
      )}
    </>
  );
}

export default function DinnerFeedback(props) {
  const { state, token, eventName, supportEmail, submitted, answers, canEdit, editableUntilText } = props;
  // view: 'form' | 'thanks' | 'expired'
  const [view, setView] = useState(state === 'ok' && submitted ? 'thanks' : 'form');
  const [saved, setSaved] = useState(answers);

  let body;
  if (state === 'invalid') body = <Closed />;
  else if (state === 'expired' || view === 'expired') body = <Closed expired eventName={eventName} supportEmail={supportEmail} />;
  else if (view === 'thanks') {
    body = (
      <>
        <span className="eyebrow eyebrow--accent">{eventName}</span>
        <h1 className={s.title}>Got it.</h1>
        <Thanks attended={saved?.attended} />
        {canEdit ? (
          <p className={s.note}>
            Want to change something? You can{' '}
            <button type="button" className={s.linkBtn} onClick={() => setView('form')}>
              edit your answers
            </button>{' '}
            until {editableUntilText}.
          </p>
        ) : (
          <p className={s.note}>
            Your answers are in and can no longer be edited. To withdraw a consent, use the unsubscribe link in any email or write to{' '}
            <a href={`mailto:${supportEmail}`}>{supportEmail}</a>.
          </p>
        )}
      </>
    );
  } else {
    body = (
      <>
        <span className="eyebrow eyebrow--accent">{eventName}</span>
        <h1 className={s.title}>How was dinner?</h1>
        <p className={s.lede}>
          Thanks for being part of our little experiment. A few quick taps, about 30 seconds. Only the first question is required.
        </p>
        <SurveyForm
          token={token}
          initial={saved}
          supportEmail={supportEmail}
          editableUntilText={canEdit ? editableUntilText : null}
          onSubmitted={(payload) => {
            setSaved(payload);
            setView('thanks');
            if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
          }}
          onExpired={() => setView('expired')}
        />
      </>
    );
  }

  return (
    <>
      <AdminHead title="Dinner feedback" />
      <Header />
      <main className={s.root}>
        <div className="wrap wrap--prose">{body}</div>
      </main>
      <Footer />
    </>
  );
}
