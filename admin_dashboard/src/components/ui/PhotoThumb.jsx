import { Maximize2 } from 'lucide-react';

/**
 * Photo thumbnail that opens the Lightbox. A button, not a link: the photo
 * opens in the dashboard rather than in a new tab.
 *
 * `fit` decides how the photo meets its box. `cover` fills it and crops the
 * overflow, which suits a square avatar-style tile. `contain` shows the whole
 * frame at its own aspect ratio, letterboxed — use it wherever the shape of
 * what was photographed matters, such as a client's vehicle photos. A
 * contained photo doesn't grow on hover, since scaling it would crop the very
 * edges the fit exists to keep.
 *
 * Pass `width`/`height` for a non-square box; both default to `size`.
 */
export function PhotoThumb({
  src,
  alt,
  label,
  size = 64,
  width,
  height,
  radius = 14,
  light = false,
  fit = 'cover',
  className = '',
  onClick,
}) {
  // Signatures are drawn on white and must never be cropped
  const contained = fit === 'contain' || light;
  const boxWidth = width ?? size;
  const boxHeight = height ?? size;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label || `View ${alt}`}
      title={label || 'Click to view'}
      className={`group relative shrink-0 overflow-hidden border border-line cursor-pointer transition-colors hover:border-white/30 ${
        contained && !light ? 'bg-black/35' : ''
      } ${className}`}
      style={{ width: boxWidth, height: boxHeight, borderRadius: radius }}
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        className={`size-full ${
          contained
            ? 'object-contain'
            : 'object-cover transition-transform duration-300 group-hover:scale-[1.06]'
        } ${light ? 'bg-white p-1' : ''}`}
      />
      <span className="absolute inset-0 grid place-items-center bg-black/55 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
        <Maximize2
          size={Math.max(13, Math.round(Math.min(boxWidth, boxHeight) * 0.26))}
          strokeWidth={2.4}
        />
      </span>
    </button>
  );
}
