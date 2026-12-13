import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { SESSION_EXPIRED_EVENT, clearToken, fetchCurrentAdmin, verifyAdminCode } from '../lib/api';

const AuthContext = createContext();

/**
 * Who is signed in to the dashboard. `admin` is undefined while the stored
 * token is being checked, null when signed out.
 */
export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(undefined);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    fetchCurrentAdmin()
      .then(setAdmin)
      .catch(() => setAdmin(null));

    const onExpired = () => {
      setAdmin(null);
      setExpired(true);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  // The last step of both sign-up and sign-in: the emailed code
  const verifyCode = useCallback(async (challenge, code) => {
    const signedIn = await verifyAdminCode(challenge, code);
    setExpired(false);
    setAdmin(signedIn);
  }, []);

  const signOut = useCallback(() => {
    clearToken();
    setExpired(false);
    setAdmin(null);
  }, []);

  return (
    <AuthContext.Provider value={{ admin, expired, verifyCode, signOut }}>{children}</AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
