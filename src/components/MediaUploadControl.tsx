import { useId, useRef, useState, type ChangeEvent } from 'react';
import {
  IMAGE_ACCEPT,
  VIDEO_ACCEPT,
  formatBytes,
  isSafeMediaUrl,
  uploadStaffMedia,
} from '../lib/media-upload';

type MediaUploadControlProps = {
  kind: 'image' | 'video';
  value: string;
  onChange: (nextUrl: string) => void;
  label?: string;
  urlPlaceholder?: string;
};

export default function MediaUploadControl({
  kind,
  value,
  onChange,
  label,
  urlPlaceholder,
}: MediaUploadControlProps) {
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'upload' | 'url'>(() =>
    value && /^https:\/\//i.test(value) ? 'url' : 'upload',
  );
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [filename, setFilename] = useState('');
  const [sizeLabel, setSizeLabel] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const accept = kind === 'image' ? IMAGE_ACCEPT : VIDEO_ACCEPT;
  const maxHint = kind === 'image' ? 'JPG, PNG, WebP or AVIF · Max 5 MB' : 'MP4 or WebM · Max 25 MB';
  const hasValidPreview = isSafeMediaUrl(value);

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError('');
    setSuccess('');
    setFilename(file.name);
    setSizeLabel(formatBytes(file.size));
    setProgress(0);
    setUploading(true);

    try {
      const uploaded = await uploadStaffMedia(file, kind, setProgress);
      onChange(uploaded.url);
      setFilename(uploaded.filename);
      setSizeLabel(formatBytes(uploaded.sizeBytes));
      setSuccess(
        uploaded.storage === 'r2'
          ? 'Uploaded to cloud object storage.'
          : 'Uploaded to persistent storage.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload file.');
      setProgress(0);
    } finally {
      setUploading(false);
    }
  }

  function handleRemove() {
    onChange('');
    setFilename('');
    setSizeLabel('');
    setProgress(0);
    setError('');
    setSuccess('');
  }

  return (
    <div className="media-upload-box">
      {label && <span className="media-upload-label">{label}</span>}
      <div className="media-mode-tabs" role="tablist" aria-label={`Add ${kind} method`}>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'upload'}
          className={mode === 'upload' ? 'media-mode-tab is-active' : 'media-mode-tab'}
          onClick={() => setMode('upload')}
        >
          Upload from device
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'url'}
          className={mode === 'url' ? 'media-mode-tab is-active' : 'media-mode-tab'}
          onClick={() => setMode('url')}
        >
          Add {kind} URL
        </button>
      </div>

      {mode === 'upload' ? (
        <div className="media-upload-panel">
          <input
            ref={fileRef}
            id={inputId}
            className="sr-only"
            type="file"
            accept={accept}
            onChange={handleFileSelect}
            disabled={uploading}
          />
          <div className="media-upload-actions">
            <button
              type="button"
              className="button button-outline button-small"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {uploading
                ? 'Uploading…'
                : value
                  ? `Replace ${kind}`
                  : `Upload ${kind === 'image' ? 'Image' : 'Video'}`}
            </button>
            {value && !uploading && (
              <button
                type="button"
                className="media-remove-btn"
                onClick={handleRemove}
              >
                Remove {kind}
              </button>
            )}
          </div>
          <p className="media-upload-hint">{maxHint}</p>

          {filename && (
            <p className="media-file-meta">
              <span>{filename}</span>
              {sizeLabel && <small>{sizeLabel}</small>}
            </p>
          )}

          {uploading && (
            <div className="media-progress-wrap" aria-live="polite">
              <progress value={progress} max={100} />
              <span>{progress}%</span>
            </div>
          )}
        </div>
      ) : (
        <div className="media-url-panel">
          <input
            className="input-control"
            type="text"
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              setError('');
              setSuccess('');
            }}
            placeholder={urlPlaceholder || (kind === 'image' ? 'https://example.com/photo.webp' : 'https://example.com/promo.mp4')}
          />
          <p className="media-upload-hint">Paste an HTTPS {kind} URL, or keep an uploaded `/api/media/…` path.</p>
        </div>
      )}

      {error && <p className="form-error media-feedback" role="alert">{error}</p>}
      {success && <p className="form-status media-feedback" role="status">{success}</p>}

      {hasValidPreview && (
        <div className="media-preview">
          {kind === 'image' ? (
            <img src={value} alt={filename || 'Preview'} loading="lazy" />
          ) : (
            <video src={value} controls playsInline preload="metadata" />
          )}
        </div>
      )}
    </div>
  );
}
