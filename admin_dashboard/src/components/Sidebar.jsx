import React, { useEffect, useRef } from 'react';
import {
  Building2,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Receipt,
  Settings,
  Truck,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Avatar, useSlidingIndicator } from './ui';

const NAV_ITEMS = [
  { id: 'dispatch', label: 'Dispatch', icon: LayoutDashboard },
  { id: 'map', label: 'Live Map', icon: MapIcon },
  { id: 'jobs', label: 'Jobs', icon: ClipboardList },
  { id: 'drivers', label: 'Drivers', icon: UserRound },
  { id: 'partners', label: 'Partners', icon: Building2 },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'fleet', label: 'Fleet', icon: Truck },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'earnings', label: 'Earnings', icon: Wallet },
];

const FOOTER_ITEM = { id: 'settings', label: 'Settings', icon: Settings };

/**
 * Floating glass rail, the desktop take on the client's floating tab bar:
 * icon over label, with a capsule that slides to the current page.
 */
export function Sidebar({ currentView, setCurrentView }) {
  const { register, box } = useSlidingIndicator(currentView);
  const { admin, signOut } = useAuth();
  const navRef = useRef(null);

  // On phones the bar scrolls sideways: keep the current page's tab in view
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || !box || nav.scrollWidth <= nav.clientWidth + 1) return;
    nav.scrollTo({ left: box.left - (nav.clientWidth - box.width) / 2, behavior: 'smooth' });
  }, [box]);

  const renderItem = ({ id, label, icon: Icon }) => {
    const active = currentView === id;
    return (
      <a
        key={id}
        ref={register(id)}
        href={`#${id}`}
        onClick={(e) => {
          e.preventDefault();
          setCurrentView(id);
        }}
        aria-current={active ? 'page' : undefined}
        className={`relative shrink-0 min-w-[62px] md:min-w-0 px-1.5 md:px-0 flex flex-col items-center gap-[3px] py-2 md:py-2.5 rounded-[30px] no-underline transition-colors duration-200 ${
          active ? 'text-white' : 'text-white/60 hover:text-white/90'
        }`}
      >
        <Icon size={22} strokeWidth={2} className={`transition-colors duration-200 ${active ? 'text-accent' : ''}`} />
        <span className="text-[11px] font-semibold leading-tight">{label}</span>
      </a>
    );
  };

  return (
    <aside className="glass fixed z-[100] left-3 right-3 bottom-[max(12px,env(safe-area-inset-bottom))] flex flex-row items-center p-1.5 rounded-[34px] md:right-auto md:top-3 md:bottom-3 md:w-rail md:flex-col md:px-0 md:py-5 md:rounded-[36px]">
      <img
        src="/logo_white.png"
        alt="Full Speed Logistics"
        className="hidden md:block w-[46px] mb-6 select-none"
        draggable={false}
      />

      <nav
        ref={navRef}
        className="relative flex-1 min-w-0 md:min-h-0 w-full md:px-1.5 flex flex-row md:flex-col gap-0.5 md:gap-1 overflow-x-auto md:overflow-x-hidden md:overflow-y-auto scrollbar-none rounded-[28px] md:rounded-none">
        {box && (
          <span
            aria-hidden
            className="absolute rounded-[30px] bg-white/12 transition-[top,left,width,height] duration-300 ease-out-cubic"
            style={{ top: box.top, left: box.left, width: box.width, height: box.height }}
          />
        )}
        {NAV_ITEMS.map(renderItem)}
        <div className="hidden md:block flex-1 min-h-3" />
        {renderItem(FOOTER_ITEM)}
        <button
          type="button"
          onClick={signOut}
          aria-label="Sign out"
          className="md:hidden shrink-0 min-w-[62px] px-1.5 flex flex-col items-center gap-[3px] py-2 rounded-[30px] text-white/60 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut size={22} strokeWidth={2} />
          <span className="text-[11px] font-semibold leading-tight">Sign out</span>
        </button>
      </nav>

      <div className="hidden md:block">
        <Avatar
          name={admin.fullName || admin.email}
          size={42}
          glass
          className="mt-3"
          title={`${admin.fullName || 'Admin'} · ${admin.email}`}
        />
      </div>
      <button
        type="button"
        onClick={signOut}
        aria-label="Sign out"
        title="Sign out"
        className="hidden md:flex mt-2 flex-col items-center gap-[3px] px-2 py-1.5 rounded-[18px] text-white/60 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
      >
        <LogOut size={18} strokeWidth={2} />
        <span className="text-[11px] font-semibold leading-tight">Sign out</span>
      </button>
    </aside>
  );
}
