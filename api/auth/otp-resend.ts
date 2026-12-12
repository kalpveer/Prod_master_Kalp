/* eslint-disable */
// POST /api/auth/otp-resend  { challenge_id }

import { resendLoginOtp } from '../_lib/loginOtp.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const result = await resendLoginOtp(String(req.body?.challenge_id || ''));
  if ('error' in result) return res.status(result.status).json({ error: result.error });
  return res.status(200).json({
    challenge_id: result.challengeId,
    email_hint: result.emailHint,
  });
}
