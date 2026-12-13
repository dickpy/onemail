import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import zhCN from './locales/zh-CN'
import enUS from './locales/en-US'

export type AppLanguage = 'zh-CN' | 'en'

const STORAGE_KEY = 'onemail.language'

export function normalizeLanguage(value: string | null | undefined): AppLanguage {
  return value === 'en' ? 'en' : 'zh-CN'
}

const initialLanguage = normalizeLanguage(localStorage.getItem(STORAGE_KEY))

void i18n.use(initReactI18next).init({
  resources: {
    'zh-CN': { translation: zhCN },
    en: { translation: enUS }
  },
  lng: initialLanguage,
  fallbackLng: 'zh-CN',
  supportedLngs: ['zh-CN', 'en'],
  initAsync: false,
  interpolation: { escapeValue: false },
  returnNull: false
})

i18n.on('languageChanged', (language) => {
  document.documentElement.lang = normalizeLanguage(language)
})

document.documentElement.lang = initialLanguage

export function applyLanguage(value: string | null | undefined): AppLanguage {
  const language = normalizeLanguage(value)
  localStorage.setItem(STORAGE_KEY, language)
  if (i18n.language !== language) void i18n.changeLanguage(language)
  document.documentElement.lang = language
  return language
}

export function currentLanguage(): AppLanguage {
  return normalizeLanguage(i18n.language)
}

export default i18n
