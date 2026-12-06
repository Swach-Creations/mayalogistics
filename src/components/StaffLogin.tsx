import { useState, type FormEvent } from 'react';
import { getSupabaseClient } from '../lib/supabase';

export default function StaffLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError('');
    const supabase = getSupabaseClient();
    if (!supabase) { setError('Staff access is not connected yet.'); return; }
    setBusy(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (signInError) {
      console.error('staff sign in failed', signInError);
      setError('Sign-in details could not be verified. Please check them or ask the owner to provision your staff access.');
      return;
    }
    window.location.href = '/staff';
  };

  return <div className="login-wrap"><div className="login-card"><a className="brand" href="/"><span className="brand-mark"><img src="/maya-logistics-logo-enhanced.png" alt="Maya Logistics emblem" /></span><span className="brand-copy"><strong>MAYA</strong><small>STAFF DESK</small></span></a><h1>Welcome back.</h1><p>Sign in to review customer requests and publish approved content.</p><form onSubmit={submit}><div className="form-field"><label htmlFor="staff-email">Email address</label><input className="input-control" id="staff-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></div><div className="form-field"><label htmlFor="staff-password">Password</label><input className="input-control" id="staff-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></div><button className="button button-dark" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in →'}</button></form>{error && <p className="form-error" role="alert">{error}</p>}<p className="form-footnote">Staff accounts are provisioned by the Maya owner; customer accounts are not required.</p></div></div>;
}
