import type { Metadata } from 'next';
import './globals.css';
export const metadata:Metadata={title:'KEPLER — Hiring and runway planning',description:'Test a hiring offer against your cash reserve and review it as actual cash changes.',icons:{icon:'/favicon.svg'}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
