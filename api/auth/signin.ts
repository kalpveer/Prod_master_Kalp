/* eslint-disable */
// POST /api/auth/signin  { identifier, password }
// Password check starts email OTP. Tokens are not returned until /api/auth/otp-verify.

import { startLoginOtp } from '../_lib/loginOtp.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const identifier = String(req.body?.identifier || '').trim();
  const password = String(req.body?.password || '');
  const result = await startLoginOtp(identifier, password);
  if ('error' in result) return res.status(result.status).json({ error: result.error });
  return res.status(200).json({
    challenge_id: result.challengeId,
    email_hint: result.emailHint,
  });
}
