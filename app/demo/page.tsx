import { ArrowLeft, ArrowRight, Orbit } from 'lucide-react';
import { currentUser } from '../auth';
import DecisionWorkspace from '../../components/decisions/workspace';
import './demo.css';

export const dynamic = 'force-dynamic';

export default async function DemoPage() {
  const user = await currentUser();
  return <div className="demo-room">
    <a href="#demo-content" className="demo-skip">Skip to the hiring decision</a>
    <header className="demo-mast"><div>
      <a href="/" className="demo-brand"><Orbit aria-hidden="true" size={24}/> KEPLER</a>
      <nav aria-label="Demo navigation">
        <a href="/help">Help</a>
        {user ? <a className="demo-action" href="/overview">Open workspace <ArrowRight size={15}/></a> :
          <a className="demo-action" href="/login">Sign in <ArrowRight size={15}/></a>}
      </nav>
    </div></header>
    <main id="demo-content" className="demo-body">
      <a className="demo-return" href={user?'/overview':'/'}><ArrowLeft size={14}/>{user?'Back to workspace':'Back to KEPLER'}</a>
      <DecisionWorkspace demo/>
    </main>
  </div>;
}
