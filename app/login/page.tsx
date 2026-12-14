import { cookies, headers } from 'next/headers';
import { ArrowRight, ArrowUpRight, Orbit, Mail, KeyRound, Check } from 'lucide-react';
import { currentUser } from '../auth';
import { usesLocalMailbox } from '../email-delivery';
import { safeReturnPath } from '../../lib/return-path';
import PasswordField from './password-field';
import './welcome.css';

export const dynamic = 'force-dynamic';
type Query = { deleted?:string; mode?: string; next?: string; error?: string; done?: string; delivery?: string };
type Mode = 'login' | 'register' | 'verify' | 'recover' | 'reset';
const headings: Record<Mode, string> = {
  login: 'Sign in to KEPLER', register: 'Create your account', verify: 'Verify your email',
  recover: 'Reset your password', reset: 'Choose a new password',
};
const errors: Record<string, string> = {
  email: 'Enter a valid email address.',
  password: 'Use a password between 12 and 128 characters.',
  credentials: 'The email or password was incorrect. Check your details or reset your password.',
  code: 'That code is invalid or expired. Enter your latest code or request another.',
  limit: 'Too many attempts. Try again in 15 minutes.',
  mail: 'We could not send your code. Try again later.',
};

export default async function Login({ searchParams }: { searchParams: Promise<Query> }) {
  const [user, query, jar, requestHeaders] = await Promise.all([currentUser(), searchParams, cookies(), headers()]);
  const mode = query.mode && Object.hasOwn(headings, query.mode) ? query.mode as Mode : 'login';
  const next = safeReturnPath(query.next);
  const address = jar.get('kepler_flow_email')?.value || '';
  const confirm = mode === 'verify' || mode === 'reset';
  const signup = mode === 'register' || mode === 'verify';
  const host = requestHeaders.get('host')?.replace(/:\d+$/, '') ?? '';
  const local = usesLocalMailbox(host, requestHeaders.get('x-kepler-dev-mail'));
  const step = (view: Mode) => {
    const params = new URLSearchParams();
    if (view !== 'login') params.set('mode', view);
    if (next !== '/overview') params.set('next', next);
    return '/login' + (params.size ? '?' + params : '');
  };
  const primary = mode === 'login' ? 'Sign in' : mode === 'verify' ? 'Create account' : mode === 'reset' ? 'Save new password' : 'Send code';

  return <main className="welcome">
    <header className="welcome-mast"><a href="/" className="welcome-brand"><Orbit aria-hidden size={27}/>KEPLER</a><a href="/demo">Try the hiring demo <ArrowUpRight size={15}/></a></header>
    <div className="welcome-grid">
      <section className="welcome-story" aria-label="Hiring and cash planning">
        <h1>When can we afford our next hire?</h1>
        <p>Test an offer against your cash reserve. Review the decision when the next month closes.</p>
        <figure className="welcome-example">
          <figcaption>Sora Instruments <span>Fictional company</span></figcaption>
          <p>Earliest qualifying start</p><strong>Month 4</strong>
          <dl><div><dt>Monthly offer</dt><dd>$20,000</dd></div><div><dt>Cash reserve</dt><dd>$100,000</dd></div><div><dt>Target coverage</dt><dd>90%</dd></div></dl>
          <a href="/demo">Explore the scenario <ArrowRight size={15}/></a>
        </figure>
      </section>
      <section className="welcome-panel" aria-labelledby="account-title">
        <div className="welcome-panel-icon">{confirm || mode==='recover' ? <Mail size={21}/> : <KeyRound size={21}/>}</div>
        <h2 id="account-title">{user ? 'Your workspace' : headings[mode]}</h2>
        {user ? <>
          <p>Signed in as <b>{user.email}</b></p>
          <a className="welcome-submit" href={next}>Open workspace <ArrowRight size={17}/></a>
          <form method="post" action="/api/account?action=logout"><button className="welcome-text" type="submit">Sign out or switch accounts</button></form>
        </> : <>
          <p>{mode==='login' ? 'Use your workspace email and password.' : confirm ?
            (local ? 'Use the code from your local development mailbox.' : 'Enter your latest email code. It expires in 10 minutes.') :
            signup ? 'Enter your email to verify your address and set a password.' : 'Use the email you registered with to request a reset code.'}</p>
          {query.deleted==='1' && <p role="status">Your KEPLER account has been deleted.</p>}
          {query.done === '1' && <p className="welcome-status" role="status"><Check size={16}/> Password saved. Sign in with your new password.</p>}
          {query.error && <p className="welcome-alert" role="alert">{errors[query.error] ?? 'Check your details and try again.'}</p>}
          <form method="post" action={'/api/account?action=' + mode} className="welcome-form">
            <input type="hidden" name="next" value={next}/>
            <div className="welcome-field"><label htmlFor="kepler-email">Email address</label>
              <input id="kepler-email" name="email" type="email" autoComplete="email" defaultValue={address} maxLength={254} required/>
            </div>
            {confirm && <div className="welcome-field"><label htmlFor="kepler-code">Email code</label>
              <input id="kepler-code" name="code" autoComplete="one-time-code" maxLength={16} spellCheck={false} required/>
              {local && <small>In a second terminal in the project folder, run <code>node scripts/read-local-mail.mjs</code> and enter your email when prompted.</small>}
            </div>}
            {(confirm || mode==='login') && <PasswordField create={confirm}/>}
            {mode === 'login' && <a className="welcome-forgot" href={step('recover')}>Forgot password?</a>}
            <button className="welcome-submit" type="submit">{primary} <ArrowRight size={17}/></button>
          </form>
          {confirm && <form className="welcome-resend" method="post" action={'/api/account?action='+(signup?'register':'recover')}>
            <input type="hidden" name="next" value={next}/><input type="hidden" name="email" value={address}/>
            {address ? <button className="welcome-text" type="submit">Send another code</button> : <a href={step(signup?'register':'recover')}>Request another code</a>}
          </form>}
          <div className="welcome-switch">{mode==='login' ? <>New to KEPLER? <a href={step('register')}>Create account</a></> : <a href={step('login')}>Back to sign in</a>}</div>
        </>}
      </section>
    </div>
    <footer><a href="/privacy">Privacy</a><a href="/help">Help</a><a href="/licenses">Licenses</a></footer>
  </main>;
}
