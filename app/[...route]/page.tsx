import { notFound, redirect } from 'next/navigation';
import { currentUser } from '../auth';
import { isWorkspaceRoute, workspaceSignInPath } from '../../lib/return-path';
import Application from '../application';

export const dynamic = 'force-dynamic';

type RouteProps = {
  params: Promise<{route: string[]}>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Page({params, searchParams}: RouteProps) {
  const {route} = await params;
  if (!isWorkspaceRoute(route)) notFound();
  const [page, itemId] = route;
  const user = await currentUser();
  if (!user && !['help','privacy','licenses'].includes(page)) {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(await searchParams)) {
      for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(name, item);
    }
    const path = '/' + route.join('/') + (query.size ? '?' + query : '');
    redirect(workspaceSignInPath(path));
  }
  return <Application page={page} itemId={itemId} signedIn={Boolean(user)}/>;
}
