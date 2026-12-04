import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18nContext'
import type { LocalLibrary } from '../lib/localLibrary'
import { listLibraryBackups, restoreLibraryBackup, type LibraryBackup } from '../lib/localLibraryPersistence'
import { Button } from './ui/Button'

function backupDate(date: number, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'long' }).format(date)
}

export function LibraryRecoveryNotice({ backup, onDismiss }: { backup: LibraryBackup; onDismiss: () => void }) {
  const { t, locale } = useI18n()
  return <div className="mx-6 mt-3 flex items-center justify-between gap-3 border border-amber-700/70 bg-[#342c1d] px-4 py-2 text-xs text-amber-100">
    <span role="status">{backup.savedAt === null ? t('libraryBackupRecovered') : t('libraryBackupRecoveredDated', { date: backupDate(backup.savedAt, locale) })}</span>
    <Button variant="secondary" size="sm" onClick={onDismiss}>{t('libraryBackupClose')}</Button>
  </div>
}

type Props = { onClose: () => void; onRestore: (library: LocalLibrary) => void }

export function LibraryBackupDialog({ onClose, onRestore }: Props) {
  const { t, locale } = useI18n()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const restoringRef = useRef(false)
  const [backups, setBackups] = useState<LibraryBackup[] | null>(null)
  const [selected, setSelected] = useState('')
  const [restoring, setRestoring] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    let active = true
    void listLibraryBackups().then(items => {
      if (active) setBackups(items)
    }).catch(() => { if (active) setError(true) })
    return () => { active = false; dialog?.close() }
  }, [])

  async function restore() {
    if (!selected || restoringRef.current) return
    restoringRef.current = true
    setRestoring(true)
    setError(false)
    try {
      const library = await restoreLibraryBackup(selected)
      onRestore(library)
    } catch {
      setError(true)
      setRestoring(false)
      restoringRef.current = false
    }
  }

  return <dialog ref={dialogRef} aria-labelledby="library-backup-title" aria-describedby="library-backup-description" onCancel={event => {
    event.preventDefault()
    if (!restoringRef.current) onClose()
  }} className="m-auto w-[min(28rem,calc(100%-2rem))] border border-[#4d5945] bg-[#1e241e] p-5 text-[#e6e7dd] shadow-2xl backdrop:bg-black/75">
    <h2 id="library-backup-title" className="font-display text-xl font-semibold">{t('libraryBackupTitle')}</h2>
    <p id="library-backup-description" className="mt-2 text-sm text-[#b1b7ab]">{t('libraryBackupDescription')}</p>
    {error && <p role="alert" className="mt-3 text-sm text-amber-100">{t('libraryBackupFailed')}</p>}
    {!error && backups === null && <p role="status" className="mt-3 text-sm">{t('localLibraryLoading')}</p>}
    {backups?.length === 0 && <p className="mt-3 text-sm">{t('libraryBackupEmpty')}</p>}
    {Boolean(backups?.length) && <fieldset disabled={restoring} className="mt-3 space-y-1">
      <legend className="sr-only">{t('libraryBackupSelect')}</legend>
      {backups?.map(backup => <label key={backup.id} className="flex min-h-10 cursor-pointer items-center gap-2 border border-[#343b32] bg-[#252c23] px-3 text-sm">
        <input type="radio" name="library-backup" value={backup.id} checked={selected === backup.id} onChange={() => setSelected(backup.id)} />
        {backup.savedAt === null ? t('unknownDate') : backupDate(backup.savedAt, locale)}
      </label>)}
    </fieldset>}
    <div className="mt-5 flex flex-wrap justify-end gap-2">
      <Button variant="secondary" onClick={onClose} disabled={restoring}>{t('libraryBackupClose')}</Button>
      <Button variant="primary" onClick={() => void restore()} disabled={!selected || restoring}>{t(restoring ? 'libraryBackupRestoring' : 'libraryBackupRestore')}</Button>
    </div>
  </dialog>
}
