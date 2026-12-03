import { LuCompass } from 'react-icons/lu';
import { navigate } from '../store';
import { Empty } from '../ui/kit';

export function NotFound({ what }: { what?: string }) {
  return (
    <div className="card mx-auto mt-10 max-w-lg">
      <h1 className="sr-only">{what ? `${what} not found` : 'Page not found'}</h1>
      <Empty icon={<LuCompass />} title={what ? `${what} not found` : 'Page not found'} sub="This page does not exist in KovaRisk, or the case belongs to a different demo session." action={<button className="btn btn-primary" onClick={() => navigate('/overview')}>Back to command centre</button>} />
    </div>
  );
}
