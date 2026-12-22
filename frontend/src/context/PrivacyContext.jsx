import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { formatCurrency } from '../lib/constants';

const STORAGE_KEY = 'rotina-privacy';
const PrivacyContext = createContext(null);

export function PrivacyProvider({ children }) {
  const [privacyMode, setPrivacyMode] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, privacyMode ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }, [privacyMode]);

  const togglePrivacyMode = useCallback(() => {
    setPrivacyMode((prev) => !prev);
  }, []);

  const maskCurrency = useCallback(
    (value, { signed = false, isIncome = false } = {}) => {
      if (privacyMode) {
        if (signed) return `${isIncome ? '+' : '-'}R$ ••••`;
        return 'R$ ••••';
      }

      if (signed) {
        const absFormatted = formatCurrency(Math.abs(Number(value) || 0));
        return `${isIncome ? '+' : '-'}${absFormatted}`;
      }

      return formatCurrency(value);
    },
    [privacyMode]
  );

  return (
    <PrivacyContext.Provider value={{ privacyMode, togglePrivacyMode, maskCurrency }}>
      {children}
    </PrivacyContext.Provider>
  );
}

export function usePrivacy() {
  const ctx = useContext(PrivacyContext);
  if (!ctx) {
    throw new Error('usePrivacy deve ser utilizado dentro de PrivacyProvider.');
  }
  return ctx;
}
