/* eslint-disable */
// Password check + Resend email OTP. Tokens stay on the server until the code is verified.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { ConfigError, getAdmin } from './supabaseAdmin.js';

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_WAIT_MS = 45 * 1000;
const MAX_ATTEMPTS = 5;

export type OtpStartOk = { challengeId: string; emailHint: string };
export type OtpFail = { error: string; status: number };

function hashCode(challengeId: string, code: string) {
  const pepper = process.env.RESEND_API_KEY || 'otp';
  return createHash('sha256').update(`${challengeId}:${code}:${pepper}`).digest('hex');
}

function codesMatch(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function emailHint(email: string) {
  const [user, domain] = email.split('@');
  if (!user || !domain) return 'your email';
  return `${user.slice(0, 1)}***@${domain}`;
}

function sixDigit() {
  return String(randomInt(100000, 1000000));
}

function fromAddress() {
  return process.env.RESEND_FROM?.trim() || 'Productica <noreply@agents.productica.in>';
}

async function sendCode(email: string, code: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new ConfigError('RESEND_API_KEY is not set.');
  const resend = new Resend(key);
  const { error } = await resend.emails.send({
    from: fromAddress(),
    to: email,
    subject: `${code} is your Productica sign-in code`,
    text: `Your Productica sign-in code is ${code}. It expires in 10 minutes. If you did not try to sign in, you can ignore this email.`,
    html: `<!doctype html>
<html>
  <body style="margin:0;background:#111;color:#f4f1ea;font-family:Georgia,Times,serif;">
    <div style="max-width:440px;margin:40px auto;padding:32px 28px;">
      <p style="margin:0 0 28px;letter-spacing:0.28em;font-size:11px;text-transform:uppercase;color:#f4f1ea99;font-family:ui-monospace,Menlo,monospace;">Productica</p>
      <p style="margin:0 0 8px;font-size:18px;font-weight:300;">Your sign-in code</p>
      <p style="margin:16px 0 28px;font-size:34px;letter-spacing:0.28em;font-weight:600;">${code}</p>
      <p style="margin:0;font-size:13px;line-height:1.5;color:#f4f1ea99;">Expires in 10 minutes. If you did not try to sign in, ignore this email.</p>
    </div>
  </body>
</html>`,
  });
  if (error) throw new Error(error.message);
}

async function passwordSession(identifier: string, password: string) {
  let email = identifier.toLowerCase();
  if (!email.includes('@')) {
    const { data } = await getAdmin().from('profiles').select('email').eq('username', email).maybeSingle();
    if (!data?.email) return { error: 'Username or password is incorrect.', status: 401 } as const;
    email = String(data.email).toLowerCase();
  }

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anon) return { error: 'Auth is not configured.', status: 500 } as const;

  const { data, error } = await createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.signInWithPassword({ email, password });

  if (error || !data.session || !data.user) {
    return { error: 'Username or password is incorrect.', status: 401 } as const;
  }

  return {
    email,
    userId: data.user.id,
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  };
}

function missingTable(err: { message?: string; code?: string } | null) {
  const msg = String(err?.message || '').toLowerCase();
  return err?.code === '42P01' || (msg.includes('login_otps') && msg.includes('does not exist'));
}

export async function startLoginOtp(identifier: string, password: string): Promise<OtpStartOk | OtpFail> {
  if (!identifier || !password) {
    return { error: 'Enter your username or email, and your password.', status: 400 };
  }
  if (!process.env.RESEND_API_KEY) {
    return { error: 'Email codes are not configured yet.', status: 500 };
  }

  try {
    const session = await passwordSession(identifier, password);
    if ('error' in session) return session;

    const admin = getAdmin();
    await admin.from('login_otps').delete().lt('expires_at', new Date().toISOString());
    await admin.from('login_otps').delete().eq('user_id', session.userId);

    const challengeId = crypto.randomUUID();
    const code = sixDigit();
    const expires = new Date(Date.now() + OTP_TTL_MS).toISOString();

    const { error: insertErr } = await admin.from('login_otps').insert({
      id: challengeId,
      user_id: session.userId,
      email: session.email,
      code_hash: hashCode(challengeId, code),
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      last_sent_at: new Date().toISOString(),
      expires_at: expires,
    });
    if (insertErr) {
      if (missingTable(insertErr)) {
        return { error: 'Login verification is not set up. Run migration 0016_login_otp.sql in Supabase.', status: 500 };
      }
      console.error('[login-otp] insert', insertErr.message);
      return { error: 'Could not start verification. Try again.', status: 500 };
    }

    try {
      await sendCode(session.email, code);
    } catch (e) {
      await admin.from('login_otps').delete().eq('id', challengeId);
      console.error('[login-otp] resend', (e as Error).message);
      return { error: 'Could not send the email code. Try again in a moment.', status: 502 };
    }

    return { challengeId, emailHint: emailHint(session.email) };
  } catch (e) {
    if (e instanceof ConfigError) return { error: e.message, status: 500 };
    console.error('[login-otp] start', e);
    return { error: 'Could not sign in. Try again.', status: 500 };
  }
}

export async function verifyLoginOtp(challengeId: string, code: string): Promise<
  | { access_token: string; refresh_token: string }
  | OtpFail
> {
  const id = challengeId.trim();
  const otp = code.replace(/\s/g, '');
  if (!id || !/^\d{6}$/.test(otp)) {
    return { error: 'Enter the 6-digit code from your email.', status: 400 };
  }

  try {
    const admin = getAdmin();
    const { data, error } = await admin.from('login_otps').select('*').eq('id', id).maybeSingle();
    if (error) {
      if (missingTable(error)) {
        return { error: 'Login verification is not set up. Run migration 0016_login_otp.sql in Supabase.', status: 500 };
      }
      return { error: 'Could not verify that code. Try again.', status: 500 };
    }
    if (!data) return { error: 'That code has expired. Sign in again.', status: 401 };

    if (new Date(data.expires_at).getTime() < Date.now()) {
      await admin.from('login_otps').delete().eq('id', id);
      return { error: 'That code has expired. Sign in again.', status: 401 };
    }

    const attempts = Number(data.attempts) || 0;
    if (attempts >= MAX_ATTEMPTS) {
      await admin.from('login_otps').delete().eq('id', id);
      return { error: 'Too many tries. Sign in again for a new code.', status: 401 };
    }

    if (!codesMatch(String(data.code_hash), hashCode(id, otp))) {
      await admin.from('login_otps').update({ attempts: attempts + 1 }).eq('id', id);
      return { error: 'That code is incorrect.', status: 401 };
    }

    await admin.from('login_otps').delete().eq('id', id);
    return { access_token: data.access_token, refresh_token: data.refresh_token };
  } catch (e) {
    if (e instanceof ConfigError) return { error: e.message, status: 500 };
    console.error('[login-otp] verify', e);
    return { error: 'Could not verify that code. Try again.', status: 500 };
  }
}

export async function resendLoginOtp(challengeId: string): Promise<OtpStartOk | OtpFail> {
  const id = challengeId.trim();
  if (!id) return { error: 'Sign in again for a new code.', status: 400 };
  if (!process.env.RESEND_API_KEY) {
    return { error: 'Email codes are not configured yet.', status: 500 };
  }

  try {
    const admin = getAdmin();
    const { data, error } = await admin.from('login_otps').select('*').eq('id', id).maybeSingle();
    if (error || !data) return { error: 'That code has expired. Sign in again.', status: 401 };
    if (new Date(data.expires_at).getTime() < Date.now()) {
      await admin.from('login_otps').delete().eq('id', id);
      return { error: 'That code has expired. Sign in again.', status: 401 };
    }

    const waited = Date.now() - new Date(data.last_sent_at).getTime();
    if (waited < RESEND_WAIT_MS) {
      const wait = Math.ceil((RESEND_WAIT_MS - waited) / 1000);
      return { error: `Wait ${wait}s before sending another code.`, status: 429 };
    }

    const code = sixDigit();
    const { error: updErr } = await admin
      .from('login_otps')
      .update({
        code_hash: hashCode(id, code),
        attempts: 0,
        last_sent_at: new Date().toISOString(),
      })
      .eq('id', id);
    if (updErr) return { error: 'Could not send another code. Try again.', status: 500 };

    try {
      await sendCode(data.email, code);
    } catch (e) {
      console.error('[login-otp] resend', (e as Error).message);
      return { error: 'Could not send the email code. Try again in a moment.', status: 502 };
    }

    return { challengeId: id, emailHint: emailHint(data.email) };
  } catch (e) {
    if (e instanceof ConfigError) return { error: e.message, status: 500 };
    console.error('[login-otp] resend', e);
    return { error: 'Could not send another code. Try again.', status: 500 };
  }
}
