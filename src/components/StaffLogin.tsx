import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';

export default function StaffLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('staff/login', 'POST', {email, password});
      window.location.assign('/staff');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sign in.');
    } finally { setBusy(false); }
  };

  return <div className="login-wrap"><div className="login-card"><a className="brand" href="/"><span className="brand-mark"><img src="/maya-logistics-logo-enhanced.png" alt="Maya Logistics emblem" /></span><span className="brand-copy"><strong>MAYA</strong><small>STAFF DESK</small></span></a><h1>Welcome back.</h1><p>Sign in to review customer requests and publish approved content.</p><form onSubmit={submit}><div className="form-field"><label htmlFor="staff-email">Email address</label><input className="input-control" id="staff-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></div><div className="form-field"><label htmlFor="staff-password">Password</label><input className="input-control" id="staff-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></div><button className="button button-dark" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in →'}</button></form>{error && <p className="form-error" role="alert">{error}</p>}<p className="form-footnote">Staff accounts are provisioned by the Maya owner; customer accounts are not required.</p></div></div>;
}
