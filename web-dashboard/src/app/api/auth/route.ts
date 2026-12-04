import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const { pin } = await request.json();

  if (pin === process.env.DASHBOARD_PIN) {
    const response = NextResponse.json({ success: true });
    response.cookies.set('rvm_auth', 'verified', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 60 * 60 * 12,
      path: '/',
    });
    return response;
  }

  return NextResponse.json({ success: false, message: 'PIN salah' }, { status: 401 });
}