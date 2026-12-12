import { FunctionsHttpError } from '@supabase/supabase-js';
import { getSupabase } from './supabase';

/** Call a Supabase Edge Function with the signed-in user's JWT. Pickaxe never runs in the browser. */
export async function invokeFunction<T>(name: string, body?: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().functions.invoke(name, { body });
  if (!error) return data as T;

  let message = error.message || 'Something went wrong.';

  if (error instanceof FunctionsHttpError) {
    // Always try to read a structured { error } payload first.
    const payload = await error.context.json().catch(() => null) as { error?: string } | null;
    if (payload?.error) {
      message = payload.error;
    } else {
      // Fall back to the raw HTTP status text so the user sees something useful.
      const status: number = (error.context as Response).status ?? 0;
      if (status === 429) message = 'You have reached your usage limit. Add slots to continue.';
      else if (status === 401) message = 'Your session expired. Please sign in again.';
      else if (status === 403) message = 'Access denied.';
      else if (status >= 500)  message = 'The server encountered an error. Please try again in a moment.';
      else if (status >= 400)  message = `Request error (${status}). Please check your inputs.`;
    }
  }

  throw new Error(message);
}
