/* eslint-disable */
// POST /api/auth/otp-verify  { challenge_id, code }

import { verifyLoginOtp } from '../_lib/loginOtp.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const result = await verifyLoginOtp(
    String(req.body?.challenge_id || ''),
    String(req.body?.code || ''),
  );
  if ('error' in result) return res.status(result.status).json({ error: result.error });
  return res.status(200).json({
    access_token: result.access_token,
    refresh_token: result.refresh_token,
  });
}
