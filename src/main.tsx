import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getPlatform, navigate, startLive, usePath, usePlatform } from './app/store';
import { Shell } from './app/Shell';
import { Toasts } from './app/ui/kit';
import { LoginPage } from './app/pages/Login';
import { OverviewPage } from './app/pages/Overview';
import { QueuePage } from './app/pages/Queue';
import { CasePage } from './app/pages/Case';
import { NetworkPage } from './app/pages/Network';
import { SimulatorPage } from './app/pages/Simulator';
import { LabPage } from './app/pages/Lab';
import { RulesPage } from './app/pages/Rules';
import { FairnessPage } from './app/pages/Fairness';
import { AuditPage } from './app/pages/Audit';
import { ReportsPage } from './app/pages/Reports';
import { AboutPage } from './app/pages/About';
import { NotFound } from './app/pages/NotFound';
import { DeskPage } from './app/pages/Desk';
import { RegistryPage } from './app/pages/Registry';
import { PolicyPage } from './app/pages/Policy';

const TITLES: Record<string, string> = {
  desk: 'My desk', registry: 'Case registry', overview: 'Command centre', queue: 'Alert queue', cases: 'Case', network: 'Mule network', simulator: 'Customer app',
  lab: 'Scenario lab', rules: 'Rules studio', fairness: 'Fairness and quality', audit: 'Audit log', reports: 'Reports', policy: 'AML compliance', about: 'How it works', login: 'Sign in',
};

function Routes() {
  const path = usePath().split('?')[0];
  const p = usePlatform();
  const seg = path.split('/').filter(Boolean);
  useEffect(() => {
    document.title = `${TITLES[seg[0] ?? 'login'] ?? 'Not found'}${seg[1] ? ` ${seg[1]}` : ''} | KovaRisk`;
  }, [path]);
  useEffect(() => {
    if (!p.loggedIn && seg[0] !== 'login' && seg[0] !== 'about') navigate('/login', true);
    if (p.loggedIn && (path === '/' || seg[0] === 'login')) navigate('/desk', true);
  }, [p.loggedIn, path]);
  if (seg[0] === 'login' || (!p.loggedIn && seg[0] !== 'about')) return <LoginPage />;
  let page;
  switch (seg[0]) {
    case 'desk': page = <DeskPage />; break;
    case 'registry': page = <RegistryPage />; break;
    case 'overview': page = <OverviewPage />; break;
    case 'queue': page = <QueuePage />; break;
    case 'cases': page = <CasePage id={seg[1] ?? ''} />; break;
    case 'network': page = <NetworkPage />; break;
    case 'simulator': page = <SimulatorPage />; break;
    case 'lab': page = <LabPage />; break;
    case 'rules': page = <RulesPage />; break;
    case 'fairness': page = <FairnessPage />; break;
    case 'audit': page = <AuditPage />; break;
    case 'reports': page = <ReportsPage />; break;
    case 'policy': page = <PolicyPage />; break;
    case 'about': page = <AboutPage />; break;
    default: page = <NotFound />;
  }
  return <Shell>{page}</Shell>;
}

function Boot() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Let the splash paint, then build the bank and replay this tab's session.
    const id = window.setTimeout(() => { getPlatform(); setReady(true); }, 30);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => (ready ? startLive() : undefined), [ready]);
  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
          <div className="text-[14px] font-medium">Starting KovaRisk</div>
          <div className="t3 mt-1 text-[12.5px]">Generating 90 days of bank activity and scoring 2,000+ payments in your browser</div>
        </div>
      </div>
    );
  }
  return (<><Routes /><Toasts /></>);
}

createRoot(document.getElementById('root')!).render(<StrictMode><Boot /></StrictMode>);
