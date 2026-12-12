import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react';
import { SurfaceCard } from './SurfaceCard';

/**
 * A table inside a card that scrolls under its sticky header. Below md it
 * stacks: the header row hides and each row becomes a block of labelled lines
 * (see Td's `label`), so nothing scrolls sideways on a phone. On desktop,
 * `fill` makes it take the page's leftover height and scroll inside; without
 * it the card is as tall as its rows and the page scrolls instead.
 */
export function TableCard({ minWidth, fill = true, className = '', ref, children }) {
  return (
    <SurfaceCard
      ref={ref}
      className={`shrink-0 scroll-mt-4 scrollbar-thin ${fill ? 'md:shrink md:flex-1 md:min-h-[240px] md:overflow-auto' : 'md:overflow-x-auto'} ${className}`}
    >
      <table
        className="w-full text-left border-collapse max-md:block max-md:[&>tbody]:block max-md:[&>thead]:hidden md:min-w-(--table-min-w)"
        style={minWidth ? { '--table-min-w': `${minWidth}px` } : undefined}
      >
        {children}
      </table>
    </SurfaceCard>
  );
}

/** Header cell. With `onSort` it is clickable and shows `sorted` ('asc' | 'desc' | null). */
export function Th({ onSort, sorted, className = '', children }) {
  const SortIcon = sorted === 'asc' ? ChevronUp : sorted === 'desc' ? ChevronDown : ChevronsUpDown;
  return (
    <th
      aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
      className={`sticky top-0 z-10 bg-surface px-4 py-3.5 border-b border-white/6 text-[11px] font-bold uppercase tracking-[1.2px] text-white/45 whitespace-nowrap ${className}`}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className={`inline-flex items-center gap-1 uppercase tracking-[1.2px] cursor-pointer transition-colors hover:text-white ${
            sorted ? 'text-white/80' : ''
          }`}
        >
          {children}
          <SortIcon size={13} strokeWidth={2.4} className={sorted ? '' : 'opacity-50'} />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function Tr({ onClick, className = '', children }) {
  return (
    <tr
      onClick={onClick}
      className={`border-b border-white/6 last:border-0 transition-colors hover:bg-white/3 max-md:flex max-md:flex-col max-md:px-4 max-md:py-3 ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {children}
    </tr>
  );
}

/**
 * Body cell. On phones a cell with a `label` is a line with the label on the
 * left and the value on the right; one without spans the row, left aligned.
 */
const STACKED_LABEL =
  'max-md:flex max-md:items-center max-md:justify-between max-md:gap-4 max-md:text-right max-md:before:content-[attr(data-label)] max-md:before:shrink-0 max-md:before:text-left max-md:before:text-[12px] max-md:before:font-medium max-md:before:text-white/45';

export function Td({ label, className = '', children, ...props }) {
  return (
    <td
      {...props}
      data-label={label}
      className={`px-4 py-3.5 text-[13px] align-middle max-md:px-0 max-md:py-1.5 ${label ? STACKED_LABEL : 'max-md:block'} ${className}`}
    >
      {label ? <div className="min-w-0 md:contents">{children}</div> : children}
    </td>
  );
}

export function EmptyRow({ colSpan, children }) {
  return (
    <tr className="max-md:block">
      <td colSpan={colSpan} className="px-4 py-16 text-center text-[14px] text-white/55 max-md:block">
        {children}
      </td>
    </tr>
  );
}
