import { isAuthenticated } from "../auth/state";
import { isOfflineMode } from "../utils/env";

/**
 * Whether results are kept in this browser (IndexedDB) rather than the
 * account: always without a backend, and online for guests, so playing
 * without an account loses nothing. Signed in, results go to the account.
 */
export function usesLocalResults(): boolean {
  return isOfflineMode() || !isAuthenticated();
}
