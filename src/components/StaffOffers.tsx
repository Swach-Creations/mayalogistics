import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { isSafeMediaUrl } from '../lib/media-upload';
import MediaUploadControl from './MediaUploadControl';
import { OfferModalCard, type PublicOffer } from './OffersPopup';

type StaffOffer = PublicOffer & {
  is_published: boolean;
  is_enabled: boolean;
  schedule_state?: 'active' | 'scheduled' | 'expired';
  created_at?: string;
  updated_at?: string;
};

type OfferDraft = {
  title: string;
  short_description: string;
  detailed_text: string;
  validity_text: string;
  media_type: 'none' | 'image' | 'video';
  media_url: string;
  media_alt: string;
  cta_text: string;
  cta_url: string;
  is_published: boolean;
  is_enabled: boolean;
  start_date: string;
  end_date: string;
  display_order: number;
};

const emptyDraft = (nextOrder = 0): OfferDraft => ({
  title: '',
  short_description: '',
  detailed_text: '',
  validity_text: '',
  media_type: 'none',
  media_url: '',
  media_alt: '',
  cta_text: '',
  cta_url: '',
  is_published: false,
  is_enabled: true,
  start_date: '',
  end_date: '',
  display_order: nextOrder,
});

const describe = (error: unknown) =>
  error instanceof Error ? error.message : 'Unable to complete this action.';

function toPreviewOffer(draft: OfferDraft, id = 'preview'): PublicOffer {
  return {
    id,
    title: draft.title.trim() || 'Untitled offer',
    short_description: draft.short_description.trim(),
    detailed_text: draft.detailed_text.trim(),
    validity_text: draft.validity_text.trim(),
    media_type: draft.media_type,
    media_url: draft.media_url.trim(),
    media_alt: draft.media_alt.trim(),
    cta_text: draft.cta_text.trim(),
    cta_url: draft.cta_url.trim(),
    start_date: draft.start_date || null,
    end_date: draft.end_date || null,
    display_order: draft.display_order,
  };
}

function validitySummary(offer: StaffOffer): string {
  if (offer.validity_text) return offer.validity_text;
  if (offer.start_date && offer.end_date) return `${offer.start_date} to ${offer.end_date}`;
  if (offer.start_date) return `From ${offer.start_date}`;
  if (offer.end_date) return `Until ${offer.end_date}`;
  return 'No expiry date';
}

export default function StaffOffers() {
  const [offers, setOffers] = useState<StaffOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<OfferDraft>(() => emptyDraft(0));
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewOffer, setPreviewOffer] = useState<PublicOffer | null>(null);

  async function loadOffers() {
    const data = await api<StaffOffer[]>('staff/offers');
    setOffers(data);
  }

  useEffect(() => {
    loadOffers()
      .catch((e) => setError(describe(e)))
      .finally(() => setLoading(false));
  }, []);

  function startNew() {
    setEditingId(null);
    setDraft(emptyDraft(offers.length));
    setError('');
    setNotice('');
    setEditorOpen(true);
  }

  function startEdit(offer: StaffOffer) {
    setEditingId(offer.id);
    setDraft({
      title: offer.title,
      short_description: offer.short_description || '',
      detailed_text: offer.detailed_text || '',
      validity_text: offer.validity_text || '',
      media_type: offer.media_type || 'none',
      media_url: offer.media_url || '',
      media_alt: offer.media_alt || '',
      cta_text: offer.cta_text || '',
      cta_url: offer.cta_url || '',
      is_published: Boolean(offer.is_published),
      is_enabled: Boolean(offer.is_enabled),
      start_date: offer.start_date || '',
      end_date: offer.end_date || '',
      display_order: offer.display_order ?? 0,
    });
    setError('');
    setNotice('');
    setEditorOpen(true);
  }

  function cancelEdit() {
    setEditorOpen(false);
    setEditingId(null);
    setError('');
  }

  async function saveOffer(event: FormEvent, forcePublished?: boolean) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const payload = {
      ...draft,
      is_published: forcePublished !== undefined ? forcePublished : draft.is_published,
      start_date: draft.start_date || null,
      end_date: draft.end_date || null,
    };
    try {
      if (editingId) {
        await api(`staff/offers/${editingId}`, 'PUT', payload);
        setNotice(payload.is_published ? 'Offer updated.' : 'Offer saved as draft.');
      } else {
        await api('staff/offers', 'POST', payload);
        setNotice(payload.is_published ? 'Offer created and published.' : 'Offer saved as draft.');
      }
      await loadOffers();
      setEditorOpen(false);
      setEditingId(null);
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }

  async function toggleEnabled(offer: StaffOffer) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(`staff/offers/${offer.id}/toggle`, 'PATCH', { is_enabled: !offer.is_enabled });
      await loadOffers();
      setNotice(!offer.is_enabled ? 'Offer enabled.' : 'Offer disabled.');
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }

  async function moveOffer(index: number, delta: -1 | 1) {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= offers.length) return;
    const reordered = [...offers];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(nextIndex, 0, moved);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('staff/offers/reorder', 'POST', { ids: reordered.map((o) => o.id) });
      setOffers(reordered.map((o, i) => ({ ...o, display_order: i })));
      setNotice('Offer order updated.');
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }

  async function deleteOffer(id: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api<{ ok: boolean }>(`staff/offers/${id}`, 'DELETE');
      setConfirmDeleteId(null);
      if (editingId === id) cancelEdit();
      await loadOffers();
      setNotice('Offer deleted.');
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dashboard-card offers-workspace" aria-labelledby="offers-management-heading">
      <div className="offers-head">
        <div>
          <h2 id="offers-management-heading">Offers Management</h2>
          <p className="tracking-muted">
            Create and manage promotional offers for the homepage popup. Only published, enabled offers within their schedule appear to visitors.
          </p>
        </div>
        {!editorOpen && (
          <button type="button" className="button button-red" onClick={startNew} disabled={busy}>
            + Add new offer
          </button>
        )}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-status" role="status">{notice}</p>}

      {editorOpen && (
        <form className="offer-editor-form" onSubmit={(e) => saveOffer(e)}>
          <h3>{editingId ? 'Edit offer' : 'New offer'}</h3>
          <div className="offer-form-grid">
            <label className="form-field offer-field-full">
              Offer title <span>*</span>
              <input
                className="input-control"
                required
                maxLength={160}
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="e.g. Festive International Shipping Offer"
              />
            </label>

            <label className="form-field offer-field-full">
              Short description
              <textarea
                className="input-control"
                rows={2}
                maxLength={400}
                value={draft.short_description}
                onChange={(e) => setDraft({ ...draft, short_description: e.target.value })}
                placeholder="Concise summary displayed prominently in the popup."
              />
            </label>

            <label className="form-field offer-field-full">
              Detailed offer text
              <textarea
                className="input-control"
                rows={3}
                maxLength={2500}
                value={draft.detailed_text}
                onChange={(e) => setDraft({ ...draft, detailed_text: e.target.value })}
                placeholder="Optional terms, eligible destinations, or extra details."
              />
            </label>

            <label className="form-field">
              Validity label (optional)
              <input
                className="input-control"
                maxLength={160}
                value={draft.validity_text}
                onChange={(e) => setDraft({ ...draft, validity_text: e.target.value })}
                placeholder="e.g. Valid until 31 Jan 2027"
              />
            </label>

            <label className="form-field">
              Display priority
              <input
                className="input-control"
                type="number"
                step={1}
                min={-9999}
                max={9999}
                value={draft.display_order}
                onChange={(e) => setDraft({ ...draft, display_order: Number(e.target.value || 0) })}
              />
            </label>

            <label className="form-field">
              Start date (optional)
              <input
                className="input-control"
                type="date"
                value={draft.start_date}
                onChange={(e) => setDraft({ ...draft, start_date: e.target.value })}
              />
            </label>

            <label className="form-field">
              End date (optional)
              <input
                className="input-control"
                type="date"
                value={draft.end_date}
                onChange={(e) => setDraft({ ...draft, end_date: e.target.value })}
              />
            </label>

            <label className="form-field">
              Media type
              <select
                className="form-select"
                value={draft.media_type}
                onChange={(e) => {
                  const nextType = e.target.value as 'none' | 'image' | 'video';
                  setDraft({
                    ...draft,
                    media_type: nextType,
                    media_url: nextType === draft.media_type ? draft.media_url : '',
                    media_alt: nextType === 'none' ? '' : draft.media_alt,
                  });
                }}
              >
                <option value="none">Text only</option>
                <option value="image">Image</option>
                <option value="video">Video</option>
              </select>
            </label>

            {draft.media_type !== 'none' && (
              <label className="form-field">
                Media alt text / description
                <input
                  className="input-control"
                  maxLength={240}
                  value={draft.media_alt}
                  onChange={(e) => setDraft({ ...draft, media_alt: e.target.value })}
                  placeholder="Describe the image or video for accessibility."
                />
              </label>
            )}

            {draft.media_type !== 'none' && (
              <div className="offer-field-full">
                <MediaUploadControl
                  kind={draft.media_type}
                  value={draft.media_url}
                  onChange={(url) => setDraft({ ...draft, media_url: url })}
                  label={draft.media_type === 'image' ? 'Offer image' : 'Offer video'}
                />
              </div>
            )}

            <label className="form-field">
              CTA button text
              <input
                className="input-control"
                maxLength={60}
                value={draft.cta_text}
                onChange={(e) => setDraft({ ...draft, cta_text: e.target.value })}
                placeholder="e.g. Get a Quote"
              />
            </label>

            <label className="form-field">
              CTA destination URL
              <input
                className="input-control"
                maxLength={500}
                value={draft.cta_url}
                onChange={(e) => setDraft({ ...draft, cta_url: e.target.value })}
                placeholder="e.g. /request-quote or https://wa.me/919187307510"
              />
            </label>

            <div className="offer-toggles offer-field-full">
              <label className="staff-publish-toggle">
                <input
                  type="checkbox"
                  checked={draft.is_published}
                  onChange={(e) => setDraft({ ...draft, is_published: e.target.checked })}
                />
                Published
              </label>
              <label className="staff-publish-toggle">
                <input
                  type="checkbox"
                  checked={draft.is_enabled}
                  onChange={(e) => setDraft({ ...draft, is_enabled: e.target.checked })}
                />
                Enabled
              </label>
            </div>
          </div>

          <div className="offer-editor-actions">
            <button type="submit" className="button button-dark" disabled={busy}>
              {busy ? 'Saving…' : draft.is_published ? 'Save & publish' : 'Save offer'}
            </button>
            <button
              type="button"
              className="button button-outline"
              disabled={busy}
              onClick={(e) => saveOffer(e, false)}
            >
              Save as draft
            </button>
            <button
              type="button"
              className="button button-outline"
              onClick={() => setPreviewOffer(toPreviewOffer(draft, editingId || 'preview'))}
            >
              Preview popup
            </button>
            <button type="button" className="staff-signout" onClick={cancelEdit}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading && <p className="tracking-muted" role="status">Loading offers…</p>}
      {!loading && offers.length === 0 && !editorOpen && (
        <p className="tracking-muted">No offers yet. Click “Add new offer” to create your first promotional popup.</p>
      )}

      {offers.length > 0 && (
        <ul className="offers-list" role="list">
          {offers.map((offer, index) => {
            const thumbOk = offer.media_type !== 'none' && isSafeMediaUrl(offer.media_url);
            const statusLabel = !offer.is_published
              ? 'Draft'
              : offer.is_enabled
                ? 'Published & Enabled'
                : 'Disabled';
            const statusClass = !offer.is_published
              ? 'is-draft'
              : offer.is_enabled
                ? 'is-live'
                : 'is-disabled';

            return (
              <li key={offer.id} className="offer-row">
                <div className="offer-thumb" aria-hidden="true">
                  {thumbOk && offer.media_type === 'image' ? (
                    <img src={offer.media_url} alt="" loading="lazy" />
                  ) : offer.media_type === 'video' ? (
                    <span>VIDEO</span>
                  ) : (
                    <span>TEXT</span>
                  )}
                </div>

                <div className="offer-row-main">
                  <h3>{offer.title}</h3>
                  {offer.short_description && <p>{offer.short_description}</p>}
                  <div className="offer-badges">
                    <span className={`offer-status-pill ${statusClass}`}>{statusLabel}</span>
                    {offer.schedule_state && offer.schedule_state !== 'active' && (
                      <span className="offer-status-pill is-schedule">
                        {offer.schedule_state === 'scheduled' ? 'Scheduled' : 'Expired'}
                      </span>
                    )}
                    <span className="offer-meta-text">{validitySummary(offer)}</span>
                  </div>
                </div>

                <div className="offer-row-actions">
                  <div className="offer-order-btns">
                    <button
                      type="button"
                      className="offer-mini-btn"
                      aria-label={`Move ${offer.title} up`}
                      disabled={busy || index === 0}
                      onClick={() => moveOffer(index, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="offer-mini-btn"
                      aria-label={`Move ${offer.title} down`}
                      disabled={busy || index === offers.length - 1}
                      onClick={() => moveOffer(index, 1)}
                    >
                      ↓
                    </button>
                  </div>
                  <button
                    type="button"
                    className="offer-mini-btn"
                    disabled={busy}
                    onClick={() => toggleEnabled(offer)}
                  >
                    {offer.is_enabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    className="offer-mini-btn"
                    onClick={() => setPreviewOffer(offer)}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    className="offer-mini-btn"
                    disabled={busy}
                    onClick={() => startEdit(offer)}
                  >
                    Edit
                  </button>
                  {confirmDeleteId === offer.id ? (
                    <span className="offer-confirm-delete">
                      <button
                        type="button"
                        className="offer-mini-btn is-danger"
                        disabled={busy}
                        onClick={() => deleteOffer(offer.id)}
                      >
                        {busy ? 'Deleting…' : 'Confirm delete'}
                      </button>
                      <button
                        type="button"
                        className="offer-mini-btn"
                        disabled={busy}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="offer-mini-btn is-danger"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(offer.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {previewOffer && (
        <OfferModalCard
          offers={[previewOffer]}
          onClose={() => setPreviewOffer(null)}
          previewMode
        />
      )}
    </section>
  );
}
