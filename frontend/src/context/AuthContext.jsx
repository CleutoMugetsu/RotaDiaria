import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getAuthToken, setAuthToken, setUnauthorizedHandler } from '../lib/api';

const AuthContext = createContext(null);

function consumeOAuthTokenFromHash() {
  if (typeof window === 'undefined') return '';
  const hash = window.location.hash || '';
  if (!hash.includes('oauth_token=')) return '';
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const token = params.get('oauth_token') || '';
  if (token) {
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      window.location.hash = '';
    }
  }
  return token;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    setAuthToken('');
    setUser(null);
  }, []);

  const setSession = useCallback((token, nextUser) => {
    setAuthToken(token || '');
    setUser(nextUser || null);
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      return null;
    }
    const res = await api.me();
    setUser(res.user || null);
    return res.user || null;
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      const oauthToken = consumeOAuthTokenFromHash();
      if (oauthToken) {
        setAuthToken(oauthToken);
      }

      const token = oauthToken || getAuthToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }

      try {
        const res = await api.me();
        if (active) setUser(res.user || null);
      } catch {
        setAuthToken('');
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    }

    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await api.login({ email, password });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, setSession, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider.');
  }
  return ctx;
}
