'use client';
export default function ErrorPage({reset}:{reset:()=>void}){return <main className="status-page"><h1>This page could not load</h1><p>Your saved data is still in your account.</p><button className="btn primary" onClick={reset}>Try again</button><a className="text-link" href="/overview">Return to workspace</a></main>;}
