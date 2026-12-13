import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Splits a list into pages. Goes back to the first page whenever `resetKey`
 * changes (a new search, filter or sort), and keeps the page in range when a
 * refresh shrinks the list. Attach `listRef` to the list's container: changing
 * page brings the top of the list back into view.
 */
export function usePagination(items, { pageSize = 20, resetKey = '' } = {}) {
  const [page, setPageState] = useState(0);
  const [lastKey, setLastKey] = useState(resetKey);
  const listRef = useRef(null);

  // Reset during render rather than in an effect, so the old page never flashes
  if (resetKey !== lastKey) {
    setLastKey(resetKey);
    setPageState(0);
  }

  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pageCount - 1);
  const from = current * pageSize;
  const pageItems = items.slice(from, from + pageSize);

  const setPage = (next) => {
    setPageState(Math.min(Math.max(next, 0), pageCount - 1));
    const el = listRef.current;
    if (!el) return;
    // A list that scrolls itself goes back to its top; otherwise scroll the page to it
    if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible') {
      el.scrollTop = 0;
    }
    if (el.getBoundingClientRect().top < 0) {
      el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };

  return {
    page: current,
    setPage,
    pageCount,
    pageItems,
    total,
    from: total ? from + 1 : 0,
    to: from + pageItems.length,
    listRef,
  };
}

/** Page numbers to show: always the first and last, and the neighbours of the current page. */
function pageList(page, pageCount) {
  const pages = new Set([0, pageCount - 1, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 0 && p < pageCount).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(`gap-${p}`);
    out.push(p);
  });
  return out;
}

const STEP =
  'glass relative grid place-items-center size-10 rounded-full text-white cursor-pointer transition-colors hover:bg-white/8 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent';

/**
 * "Showing 21–40 of 57" with previous/next and page numbers. Phones get
 * "Page 2 of 3" in place of the numbers. Renders nothing for a single page.
 */
export function Pagination({ page, pageCount, from, to, total, onChange, noun = 'items', className = '' }) {
  if (pageCount <= 1) return null;

  return (
    <nav
      aria-label="Pagination"
      className={`flex flex-wrap items-center justify-between gap-3 shrink-0 ${className}`}
    >
      <p className="text-[13px] text-white/55 tabular-nums">
        Showing <span className="font-semibold text-white/85">{from}–{to}</span> of {total} {noun}
      </p>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className={STEP}
          onClick={() => onChange(page - 1)}
          disabled={page === 0}
          aria-label="Previous page"
        >
          <ChevronLeft size={18} strokeWidth={2.2} />
        </button>

        <span className="md:hidden px-2 text-[13px] font-semibold text-white/80 tabular-nums">
          Page {page + 1} of {pageCount}
        </span>

        <div className="hidden md:flex items-center gap-1">
          {pageList(page, pageCount).map((p) =>
            typeof p === 'string' ? (
              <span key={p} className="w-6 text-center text-white/40">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onChange(p)}
                aria-current={p === page ? 'page' : undefined}
                className={`min-w-10 h-10 px-2 rounded-full text-[13px] tabular-nums cursor-pointer transition-colors ${
                  p === page
                    ? 'bg-white/14 font-bold text-white'
                    : 'font-medium text-white/55 hover:text-white hover:bg-white/5'
                }`}
              >
                {p + 1}
              </button>
            ),
          )}
        </div>

        <button
          type="button"
          className={STEP}
          onClick={() => onChange(page + 1)}
          disabled={page === pageCount - 1}
          aria-label="Next page"
        >
          <ChevronRight size={18} strokeWidth={2.2} />
        </button>
      </div>
    </nav>
  );
}
