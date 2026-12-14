import {NextResponse} from 'next/server';
export const dynamic='force-dynamic';
function retired(){return NextResponse.json({error:'This API version has been retired. Reload KEPLER to use the current workspace.'},{status:410,headers:{'Cache-Control':'no-store'}});}
export const GET=retired;export const POST=retired;
