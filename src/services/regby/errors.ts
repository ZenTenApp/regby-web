/**
 * The app's wording for every reason a ReGBY call can fail. The SDK names
 * the reason; the words are this app's, so the screens and the Figma agree
 * on them. The broker sends no text with a failure, by design.
 */
import type { RegbyErrorReason } from '@regby/sdk';

/** A refused redeem leaves nothing to retry with that code, whichever
 *  refusal it was; the redeem screen's title tells them apart. */
const NEW_CODE_TEXT = 'Request and enter new code.';

export const REGBY_ERROR_TEXT: Record<RegbyErrorReason, string> = {
  regby_code_busy: 'ReGBY is busy right now. Try again in a moment.',
  regby_code_not_found: NEW_CODE_TEXT,
  regby_code_expired: NEW_CODE_TEXT,
  regby_code_already_redeemed: NEW_CODE_TEXT,
  regby_code_locked: NEW_CODE_TEXT,
  'invalid-code': 'Enter the 8-digit code.',
  'too-long': 'This text is too long for ReGBY. Shorten it and try again.',
  binary: 'This text contains characters ReGBY cannot carry.',
  // Unused while no content policy is set; the Record needs every reason.
  'content-policy': 'This text cannot be shared through ReGBY.',
  'no-relay': 'Could not reach the ReGBY relays. Check your connection.',
  'not-published': 'No relay accepted the request. Try again.',
  timeout: 'ReGBY did not answer in time. Try again.',
  aborted: 'The request was cancelled.',
  malformed: 'ReGBY sent an answer this app could not read.',
  signer: 'Your key could not sign or encrypt the request. Try again.',
  environment: 'This browser lacks something ReGBY needs. Try another browser.',
  closed: 'ReGBY was closed. Pick your role again.',
};
