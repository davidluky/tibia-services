'use client'
import { useLanguage } from '@/lib/language-context'

export function Footer() {
  const { t } = useLanguage()

  return (
    <footer className="border-t border-border bg-bg-card mt-20">
      <div className="max-w-6xl mx-auto px-4 py-8 text-center text-text-muted text-sm">
        <p>© {new Date().getFullYear()} Tibia Services. {t('footer_not_affiliated')}</p>
        <p className="mt-1 text-xs">
          {t('footer_trademark')}
        </p>
        <div className="flex gap-4 mt-4 justify-center">
          <a href="/termos" className="text-text-muted hover:text-gold transition-colors text-xs">{t('footer_terms')}</a>
          <a href="/privacidade" className="text-text-muted hover:text-gold transition-colors text-xs">{t('footer_privacy')}</a>
        </div>
      </div>
    </footer>
  )
}
