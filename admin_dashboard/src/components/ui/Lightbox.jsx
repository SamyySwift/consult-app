import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  ImageOff,
  LoaderCircle,
  X,
} from 'lucide-react';

/** Accepts plain URLs or `{ url, label }`, and drops anything without a URL. */
const normalize = (items = []) =>
  items
    .filter(Boolean)
    .map((item) => (typeof item === 'string' ? { url: item } : item))
    .filter((item) => item?.url);

/**
 * The driver app sends pickup photos as base64 data URIs, and browsers refuse
 * to navigate a tab to one — so those photos can only be viewed in place.
 */
const isDataUri = (url = '') => url.startsWith('data:');

/** A filename for the download of a data URI, which carries none of its own. */
function downloadName(shot, index) {
  if (!isDataUri(shot.url)) return undefined;
  const slug =
    (shot.label || `photo-${index + 1}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'photo';
  // `data:image/jpeg;base64,…` → jpg
  const mime = shot.url.slice(5).split(/[;,]/)[0];
  const ext = (mime.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
  return `${slug}.${ext}`;
}

/**
 * True while a lightbox is on screen. Dialog reads it so one Escape press
 * closes the photo rather than the dialog underneath it.
 */
export const isLightboxOpen = () => document.body.dataset.lightbox === 'open';

/**
 * Full-screen photo viewer for driver photos, client documents and
 * signatures. Rendered into <body> so the drawer's blur can't trap it.
 * Arrow keys step through the set, Escape closes, clicking the photo zooms it
 * to full size.
 *
 * `light` puts the image on white, for signatures drawn in black ink.
 */
export function Lightbox({ items, startIndex = 0, title, light = false, onClose }) {
  const shots = normalize(items);
  const count = shots.length;
  const [index, setIndex] = useState(() => Math.min(Math.max(startIndex, 0), Math.max(count - 1, 0)));
  const [state, setState] = useState('loading');
  const [zoomed, setZoomed] = useState(false);

  const shot = shots[index];
  const step = useCallback(
    (delta) => count > 1 && setIndex((i) => (i + delta + count) % count),
    [count],
  );

  // Every photo starts unzoomed and loading again
  useEffect(() => {
    setState('loading');
    setZoomed(false);
  }, [shot?.url]);

  useEffect(() => {
    document.body.dataset.lightbox = 'open';
    return () => {
      delete document.body.dataset.lightbox;
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, step]);

  if (!shot) return null;

  const stop = (e) => e.stopPropagation();
  const caption = shot.label || title;
  // A data URI lives in this page only; there is no address to send a tab to
  const embedded = isDataUri(shot.url);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={caption || 'Photo viewer'}
      className="fixed inset-0 z-[400] flex flex-col bg-black/92 backdrop-blur-sm animate-fade"
      onClick={onClose}
    >
      <header
        className="flex items-center gap-3 px-4 py-3 shrink-0 text-white"
        onClick={stop}
      >
        <div className="min-w-0 flex-1">
          {caption && <div className="text-[14px] font-semibold truncate">{caption}</div>}
          {count > 1 && (
            <div className="text-[12px] text-white/55 tabular-nums">
              {index + 1} of {count}
            </div>
          )}
        </div>
        {!embedded && (
          <ViewerAction as="a" href={shot.url} target="_blank" rel="noreferrer" icon={ExternalLink} label="Open in a new tab" />
        )}
        <ViewerAction
          as="a"
          href={shot.url}
          download={downloadName(shot, index)}
          {...(embedded ? {} : { target: '_blank', rel: 'noreferrer' })}
          icon={Download}
          label="Download"
        />
        <ViewerAction icon={X} label="Close viewer" onClick={onClose} />
      </header>

      <div
        className={`relative flex-1 min-h-0 grid px-4 pb-4 scrollbar-thin ${
          zoomed ? 'overflow-auto place-items-start' : 'overflow-hidden place-items-center'
        }`}
      >
        <img
          src={shot.url}
          alt={caption || `Photo ${index + 1}`}
          onLoad={() => setState('ready')}
          onError={() => setState('failed')}
          onClick={(e) => {
            stop(e);
            if (state === 'ready') setZoomed((z) => !z);
          }}
          className={`rounded-[18px] transition-opacity duration-200 ${state === 'ready' ? 'opacity-100' : 'opacity-0'} ${
            light ? 'bg-white p-4' : ''
          } ${zoomed ? 'max-w-none cursor-zoom-out' : 'max-h-full max-w-full object-contain cursor-zoom-in'}`}
        />

        {state === 'loading' && (
          <LoaderCircle size={30} className="absolute inset-0 m-auto text-white/60 animate-spin" />
        )}
        {state === 'failed' && (
          <div className="absolute inset-0 m-auto flex flex-col items-center justify-center gap-2 text-center text-white/60">
            <ImageOff size={30} />
            <p className="text-[13px] font-medium">This photo could not be loaded.</p>
            {!embedded && (
              <a href={shot.url} target="_blank" rel="noreferrer" onClick={stop} className="text-[12px] font-semibold text-accent-light">
                Try opening it directly
              </a>
            )}
          </div>
        )}

        {count > 1 && (
          <>
            <ViewerArrow side="left" icon={ChevronLeft} label="Previous photo" onClick={() => step(-1)} />
            <ViewerArrow side="right" icon={ChevronRight} label="Next photo" onClick={() => step(1)} />
          </>
        )}
      </div>

      {count > 1 && (
        <footer className="flex justify-center gap-2 px-4 pb-4 overflow-x-auto scrollbar-none shrink-0" onClick={stop}>
          {shots.map((item, i) => (
            <button
              key={`${item.url}-${i}`}
              type="button"
              aria-label={`Show photo ${i + 1}`}
              aria-current={i === index}
              onClick={() => setIndex(i)}
              className={`size-14 shrink-0 rounded-[12px] overflow-hidden border-2 cursor-pointer transition-opacity ${
                i === index ? 'border-accent opacity-100' : 'border-white/15 opacity-55 hover:opacity-85'
              }`}
            >
              <img
                src={item.url}
                alt=""
                className={`size-full object-contain ${light ? 'bg-white' : 'bg-black/35'}`}
              />
            </button>
          ))}
        </footer>
      )}
    </div>,
    document.body,
  );
}

function ViewerAction({ as: Tag = 'button', icon: Icon, label, onClick, ...props }) {
  return (
    <Tag
      {...(Tag === 'button' ? { type: 'button' } : {})}
      {...props}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
      }}
      className="glass grid place-items-center size-10 shrink-0 rounded-full text-white cursor-pointer transition-colors hover:bg-white/10"
    >
      <Icon size={18} strokeWidth={2} />
    </Tag>
  );
}

function ViewerArrow({ side, icon: Icon, label, onClick }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`glass absolute top-1/2 -translate-y-1/2 grid place-items-center size-11 rounded-full text-white cursor-pointer transition-colors hover:bg-white/10 ${
        side === 'left' ? 'left-4' : 'right-4'
      }`}
    >
      <Icon size={22} strokeWidth={2.2} />
    </button>
  );
}
