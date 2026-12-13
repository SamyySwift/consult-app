import React, { useState } from 'react';
import { AppProvider } from './context/AppContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginView } from './views/LoginView';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { DispatchView } from './views/DispatchView';
import { FleetMapView } from './views/FleetMapView';
import { JobsView } from './views/JobsView';
import { DriversView } from './views/DriversView';
import { ClientsView } from './views/ClientsView';
import { PartnersView } from './views/PartnersView';
import { SettingsView } from './views/SettingsView';
import { FleetView } from './views/FleetView';
import { ExpensesView } from './views/ExpensesView';
import { EarningsView } from './views/EarningsView';
import { DetailDrawer } from './components/DetailDrawer';
import { NewJobDialog } from './components/NewJobDialog';
import { Loading } from './components/ui';

const PAGES = {
  dispatch: { section: 'Dispatch', title: 'Command Centre' },
  map: { section: 'Map', title: 'Live Fleet Map' },
  jobs: { section: 'Jobs', title: 'Master Transport Log' },
  drivers: { section: 'Drivers', title: 'Driver Management' },
  partners: { section: 'Partners', title: 'Partners & Affiliations' },
  clients: { section: 'Clients', title: 'Client Management' },
  fleet: { section: 'Fleet', title: 'Trucks & Carriers' },
  expenses: { section: 'Expenses', title: 'Trip & Company Expenses' },
  earnings: { section: 'Earnings', title: 'Financial Overview' },
  settings: { section: 'Settings', title: 'Pricing Configuration' },
};

function AppContent() {
  const [currentView, setCurrentView] = useState('dispatch');
  const [newJobOpen, setNewJobOpen] = useState(false);

  const renderView = () => {
    switch (currentView) {
      case 'dispatch':
        return <DispatchView />;
      case 'map':
        return <FleetMapView />;
      case 'jobs':
        return <JobsView />;
      case 'drivers':
        return <DriversView />;
      case 'partners':
        return <PartnersView />;
      case 'clients':
        return <ClientsView />;
      case 'fleet':
        return <FleetView />;
      case 'expenses':
        return <ExpensesView />;
      case 'earnings':
        return <EarningsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DispatchView />;
    }
  };

  const page = PAGES[currentView] ?? PAGES.dispatch;

  return (
    <>
      <div aria-hidden className="aurora fixed inset-0 -z-10 pointer-events-none" />
      <Sidebar currentView={currentView} setCurrentView={setCurrentView} />
      <main className="h-dvh pb-[calc(88px+env(safe-area-inset-bottom))] scroll-pb-[calc(96px+env(safe-area-inset-bottom))] md:pb-0 md:scroll-pb-0 md:pl-[calc(var(--spacing-rail)+12px)] overflow-y-auto overflow-x-hidden flex flex-col scrollbar-thin">
        <Topbar title={page.title} section={page.section} onNewJob={() => setNewJobOpen(true)} />
        <div key={currentView} className="flex-1 relative flex flex-col md:min-h-0 animate-enter">
          {renderView()}
        </div>
      </main>
      <DetailDrawer />
      {newJobOpen && <NewJobDialog onClose={() => setNewJobOpen(false)} />}
    </>
  );
}

// The dashboard, and its polling, only mount once an admin is signed in
function AuthGate() {
  const { admin } = useAuth();

  if (admin === undefined) {
    return (
      <div className="h-screen flex">
        <div aria-hidden className="aurora fixed inset-0 -z-10 pointer-events-none" />
        <Loading label="Checking your session…" />
      </div>
    );
  }
  if (!admin) return <LoginView />;

  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}

function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  );
}

export default App;
