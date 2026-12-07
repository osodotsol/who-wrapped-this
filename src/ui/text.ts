import { ApiError } from '../core/api.ts'

const MSG: Record<string, string> = {
  network: "Can't reach the server. Check your connection and try again.",
  rate: 'Easy there. Give it a few seconds and try again.',
  invalid_input: 'Something in that is not allowed. Check the fields and try again.',
  nickname_taken: 'Someone already took that name. Pick another one.',
  room_full: 'This gift already has 30 people. No room left.',
  bad_invite: "This invite link isn't right. Ask for a fresh one.",
  wrong_state: "The unwrapping has already moved on. Late guests can't join, and the moment has passed.",
  closed: 'Too late. The box was sealed before that note landed.',
  note_cap: "You've already wrapped all 3 of your notes.",
  not_ready: 'Not ready yet. You need 3 people and 3 notes to begin.',
  host_only: 'Only the host can do that.',
  own_note: 'This one is yours, so you sit this guess out.',
  already_guessed: 'Your guess is already locked in.',
  bad_target: "That guess isn't valid.",
  busy: 'The server is busy. Trying again in a moment usually works.',
  expired: 'This gift has been put away.',
  not_found: "We can't find that gift.",
  unauthorized: 'This device is not signed in to that gift.',
  too_large: 'That is too long.',
}
export function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.status === 429 ? MSG.rate! : MSG[e.code] ?? 'Something went wrong. Please try again.'
  return 'Something went wrong. Please try again.'
}
export const OCCASION_LABEL: Record<string, string> = { birthday: 'Birthday', anniversary: 'Anniversary', farewell: 'Farewell', thanks: 'Thank you', congrats: 'Congratulations', other: 'Holidays & just because' }
/** Copy per supported occasion (display only: the server stores just the value). */
export const OCCASION_COPY: Record<string, { line: string; tone: string }> = {
  birthday: { line: 'Another year, a stack of secret notes.', tone: 'ribbon' },
  anniversary: { line: 'Years of stories, told by the people who saw them.', tone: 'burgundy' },
  congrats: { line: 'Graduations, promotions, big news.', tone: 'gold' },
  farewell: { line: 'Send them off with everything you never said.', tone: 'ink' },
  thanks: { line: 'For the colleague, the coach, the friend who showed up.', tone: 'forest' },
  other: { line: 'Christmas, the holidays, or no reason at all.', tone: 'pine' },
}
export const MOODS = ['🎉', '💛', '😂', '🥹', '🔥', '✨']
