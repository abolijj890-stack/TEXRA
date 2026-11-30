import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import './styles.css';

// همان پروژه و تنظیمات احراز هویت نسخه فعلی TEXRA
const supabase = createClient(
  'https://tmyjubzteykpthtrroef.supabase.co',
  'sb_publishable_7Q27_Dpb7msTgltOYh7BKQ_yQJyzKHB',
  {
    auth: {
      storageKey: 'texra-auth-v1',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'implicit',
    },
  }
);

function BrandMark() {
  return (
    <div className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 64 64" role="img">
        <defs>
          <linearGradient id="texra-mark-light" x1="12" y1="12" x2="53" y2="53" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ffffff" />
            <stop offset="1" stopColor="#d9f4ff" />
          </linearGradient>
        </defs>
        <path d="M10 13.5h44v8H36v29h-8v-29H10z" fill="url(#texra-mark-light)" />
        <path d="m39.5 31.5 14 14-5.7 5.7-14-14z" fill="#bcecff" />
        <path d="m53.5 31.5-14 14 5.7 5.7 14-14z" fill="#ffffff" opacity=".92" />
        <circle cx="49" cy="49" r="2.2" fill="#24A1DE" />
      </svg>
    </div>
  );
}

function EnvelopeIcon() {
  return (
    <svg className="envelope-icon" viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <rect x="12" y="22" width="72" height="52" rx="12" stroke="currentColor" strokeWidth="5" />
      <path d="m17 29 31 25 31-25" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m18 68 22-20M78 68 56 48" stroke="currentColor" strokeWidth="4" strokeLinecap="round" opacity=".7" />
    </svg>
  );
}

function LoginPage() {
  const [email, setEmail] = useState('');
  const [stage, setStage] = useState('email');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const normalizedEmail = email.trim().toLowerCase();
  const validEmail = useMemo(
    () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail),
    [normalizedEmail]
  );

  useEffect(() => {
    if (seconds <= 0) return undefined;
    const timer = window.setTimeout(() => setSeconds(value => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  // درخواست واقعی Magic Link به Supabase
  async function sendMagicLink(isResend = false) {
    if (!validEmail || busy || (isResend && seconds > 0)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          shouldCreateUser: true,
          // Return to the already-used production app URL, avoiding a new redirect allow-list entry.
          emailRedirectTo: new URL('./', window.location.href).toString(),
        },
      });
      if (authError) throw authError;
      setStage('sent');
      setSeconds(60);
      setNotice(isResend ? 'لینک ورود دوباره ارسال شد.' : '');
    } catch (err) {
      setError(err?.message || 'ارسال لینک ورود انجام نشد. دوباره تلاش کن.');
      if (!isResend) setStage('email');
    } finally {
      setBusy(false);
    }
  }

  function goBack() {
    setStage('email');
    setError('');
    setNotice('');
    setSeconds(0);
  }

  return (
    <main className="login-shell" dir="rtl">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <section className="login-card" aria-live="polite">
        <header className="brand-header">
          <BrandMark />
          <h1>ورود به تک‌سرا</h1>
          <p>ارتباطاتت را از یک جای امن ادامه بده.</p>
        </header>

        <div key={stage} className="stage-content">
          {stage === 'email' ? (
            <form onSubmit={event => { event.preventDefault(); sendMagicLink(false); }}>
              <div className="section-heading">
                <h2>ورود با ایمیل</h2>
                <p>ایمیل خود را وارد کنید تا لینک ورود برایتان ارسال شود.</p>
              </div>

              <label className="field-label" htmlFor="email">ایمیل</label>
              <div className={`input-wrap ${error ? 'has-error' : ''}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="3" />
                  <path d="m4 7 8 6 8-6" />
                </svg>
                <input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="example@email.com"
                  value={email}
                  onChange={event => { setEmail(event.target.value); setError(''); }}
                  autoFocus
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'email-error' : undefined}
                />
              </div>
              {error && <p className="error-text" id="email-error">{error}</p>}

              <button className="primary-button" type="submit" disabled={!validEmail || busy}>
                {busy ? <><span className="spinner" /> در حال ارسال...</> : 'ارسال لینک ورود'}
              </button>
              <p className="legal-note">با ورود، شرایط و قوانین را می‌پذیرید.</p>
            </form>
          ) : (
            <div className="sent-state">
              <div className="envelope-wrap"><EnvelopeIcon /></div>
              <h2>ایمیل خود را بررسی کنید</h2>
              <p className="sent-description">
                ما یک لینک ورود به <strong dir="ltr">{normalizedEmail}</strong> ارسال کردیم.
                روی لینک کلیک کنید تا وارد شوید.
              </p>
              {notice && <p className="success-note">{notice}</p>}
              {error && <p className="error-text centered">{error}</p>}
              <button className="secondary-button" type="button" onClick={goBack} disabled={busy}>
                بازگشت
              </button>
              <button
                className="resend-button"
                type="button"
                onClick={() => sendMagicLink(true)}
                disabled={seconds > 0 || busy}
              >
                {busy ? 'در حال ارسال...' : seconds > 0 ? `ارسال مجدد تا ${seconds} ثانیه` : 'ارسال مجدد'}
              </button>
              <p className="spam-note">ایمیل را دریافت نکردید؟ پوشه اسپم را بررسی کنید.</p>
            </div>
          )}
        </div>

        <footer className="card-footer">
          <span className="footer-dot" />
          <span>ورود امن با لینک جادویی</span>
        </footer>
      </section>
      <p className="page-caption">TEXRA <span>·</span> THE FUTURE OF CONNECTION</p>
    </main>
  );
}

function App() {
  const [sessionReady, setSessionReady] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [sessionError, setSessionError] = useState('');

  useEffect(() => {
    let alive = true;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      setUserEmail(session?.user?.email || '');
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) throw error;
      if (data.session?.user) setUserEmail(data.session.user.email || '');
      setSessionReady(true);
    }).catch(error => {
      if (!alive) return;
      setSessionError(error?.message || 'بررسی وضعیت ورود انجام نشد. صفحه را دوباره بارگذاری کنید.');
      setSessionReady(true);
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  if (!sessionReady) {
    return <main className="loading-screen" dir="rtl"><span className="spinner" /> در حال بررسی وضعیت ورود...</main>;
  }

  if (sessionError) {
    return <main className="loading-screen" dir="rtl"><section className="login-card"><p className="error-text centered">{sessionError}</p><button className="secondary-button" onClick={() => window.location.reload()}>تلاش دوباره</button></section></main>;
  }

  if (userEmail) {
    return (
      <main className="login-shell" dir="rtl">
        <section className="login-card signed-in">
          <BrandMark />
          <h1>ورود موفق بود</h1>
          <p><strong dir="ltr">{userEmail}</strong></p>
          <p>حساب شما با موفقیت تأیید شد. برای ادامه به نسخه اصلی تک‌سرا برگردید.</p>
          <a className="primary-button link-button" href="./">رفتن به تک‌سرا</a>
        </section>
      </main>
    );
  }
  return <LoginPage />;
}

createRoot(document.getElementById('root')).render(<App />);
