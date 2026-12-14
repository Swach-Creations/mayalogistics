import { useState } from 'react';

export type DriverGrant = { token: string; expiresAt: string };

type Props = {
  initialExpiry?: string | null;
  create: () => Promise<DriverGrant>;
  revoke: () => Promise<unknown>;
};

export default function DriverLink({ initialExpiry, create, revoke }: Props) {
  const [expiresAt, setExpiresAt] = useState(initialExpiry);
  const [url, setUrl] = useState('');
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const active = !!expiresAt && new Date(expiresAt).getTime() > Date.now();

  async function change(revoking: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (revoking) {
        await revoke();
        setExpiresAt(null);
        setUrl('');
        setQr('');
        setMessage('Driver link revoked.');
      } else {
        const grant = await create();
        const driverUrl = new URL('/driver/', window.location.origin);
        driverUrl.hash = grant.token;
        setExpiresAt(grant.expiresAt);
        setUrl(driverUrl.href);
        setQr('');
        setMessage('Driver link ready.');
        const { default: QRCode } = await import('qrcode');
        const image = await QRCode.toDataURL(driverUrl.href, { width: 200, margin: 2 });
        setQr(image);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update the driver link.');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Driver link copied.');
    } catch {
      setMessage('Select and copy the private link below.');
    }
  }

  return <section className="reference-card">
    <h4>Driver handover</h4>
    <p>Share a private, 24-hour link with the assigned driver. A new link replaces the previous one.</p>
    <div className="staff-actions">
      <button type="button" className="button button-outline" onClick={() => change(false)} disabled={busy}>
        {active ? 'Replace driver link' : 'Create driver link'}
      </button>
      {active && <button type="button" className="button button-outline" onClick={() => change(true)} disabled={busy}>Revoke link</button>}
    </div>
    {url && active && <>
      {qr && <img width="200" height="200" src={qr} alt="Private driver update QR code" />}
      <label className="form-field">Private driver link
        <input className="input-control" readOnly value={url} onFocus={e => e.currentTarget.select()} />
      </label>
      <button type="button" className="button button-outline" onClick={copy}>Copy private link</button>
    </>}
    {message && <p role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
