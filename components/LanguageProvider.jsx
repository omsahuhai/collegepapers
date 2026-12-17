'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguage,
  translate,
} from '../lib/i18n/translations';

const LANGUAGE_CHANGE_EVENT = 'cp-language-change';

const LanguageContext = createContext({
  language: DEFAULT_LANGUAGE,
  mounted: false,
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (key, vars) => translate(DEFAULT_LANGUAGE, key, vars),
});

function subscribeLanguage(callback) {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event) => {
    if (!event.key || event.key === LANGUAGE_STORAGE_KEY) {
      callback();
    }
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(LANGUAGE_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(LANGUAGE_CHANGE_EVENT, callback);
  };
}

function getClientLanguageSnapshot() {
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

function getServerLanguageSnapshot() {
  return DEFAULT_LANGUAGE;
}

function subscribeNoop() {
  return () => {};
}

export function LanguageProvider({ children }) {
  const language = useSyncExternalStore(
    subscribeLanguage,
    getClientLanguageSnapshot,
    getServerLanguageSnapshot
  );
  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.lang = language;
  }, [language]);

  const setLanguage = useCallback((nextLang) => {
    const normalized = normalizeLanguage(nextLang);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage write errors in restricted browsing contexts
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(LANGUAGE_CHANGE_EVENT));
    }
  }, []);

  const toggleLanguage = useCallback(() => {
    const current = getClientLanguageSnapshot();
    setLanguage(current === 'hi' ? 'en' : 'hi');
  }, [setLanguage]);

  const t = useCallback(
    (key, vars) => translate(language, key, vars),
    [language]
  );

  const value = useMemo(
    () => ({ language, mounted, setLanguage, toggleLanguage, t }),
    [language, mounted, setLanguage, toggleLanguage, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
