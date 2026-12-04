import { Bookmark, CalendarDays, ExternalLink, FileArchive, FolderOpen, HardDriveDownload, Info, Trash2, Unlink } from 'lucide-react'
import { Button } from './ui/Button'
import { InstalledSkinPreview } from './InstalledSkinPreview'
import { getSkinPublication, type InstalledSkin } from '../lib/localLibrary'
import type { WtLiveItem } from '../lib/wtLive'
import { formatFileSize, truncateMiddle } from '../lib/format'
import { useI18n } from '../i18n/I18nContext'
import { AppTooltip } from './ui/AppTooltip'

type Props = {
  entry: InstalledSkin
  showPreview?: boolean
  onOpen: (item: WtLiveItem) => void
  onRedownload?: (item: WtLiveItem) => void
  redownloadError?: { langGroup: number; message: string }
  onUninstall: (entry: InstalledSkin) => void
  onRemoveFromLibrary?: (entry: InstalledSkin) => void
  onUnlinkPublication?: (entry: InstalledSkin) => void
  isSaved?: boolean
  onToggleSaved?: (item: WtLiveItem) => void
}

export function InstalledSkinCard({ entry, showPreview = false, onOpen, onRedownload, redownloadError, onUninstall, onRemoveFromLibrary, onUnlinkPublication, isSaved = false, onToggleSaved }: Props) {
  const { t, locale } = useI18n()
  const installedDate = entry.installedAt ? new Date(entry.installedAt) : null
  const date = installedDate && !Number.isNaN(installedDate.getTime()) ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(installedDate) : t('unknownDate')
  const publication = getSkinPublication(entry)
  const title = publication?.title || entry.folderName
  const subtitle = entry.item?.fileName || (entry.item ? entry.folderName : entry.externalPublication?.item.fileName || t('installedExternalSource'))
  const baselineInfo = entry.fingerprint?.origin === 'baseline' ? (
    <AppTooltip content={t('skinBaselineTooltip')} placement={showPreview ? 'bottom' : 'top'} align={showPreview ? 'start' : 'end'}>
      <span className="grid size-8 shrink-0 place-items-center border border-[#68603c] bg-[#2b281d]/90 text-[#e3d79e] transition-colors hover:bg-[#3a3421] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive" tabIndex={0} aria-label={t('skinBaselineTooltipLabel')}>
        <Info size={15} aria-hidden="true" />
      </span>
    </AppTooltip>
  ) : null

  return <article className="h-full flex min-w-0 flex-col border border-[#30372f] bg-wt-panel p-4 transition-colors hover:border-[#687354]">
    {showPreview && <div className="relative">
      <InstalledSkinPreview imageUrl={publication?.imageUrl} title={title} />
      {baselineInfo && <div className="absolute left-2 top-2 z-10">{baselineInfo}</div>}
      {publication && onToggleSaved && <Button
        variant="icon"
        className={`absolute right-2 top-2 z-10 size-9 border border-[#596154] bg-[#171c18c9] transition-transform duration-150 active:scale-95 ${isSaved ? 'text-[#c7d39d]' : 'text-[#d4d8cc]'}`}
        onClick={() => onToggleSaved(publication)}
        aria-label={t(isSaved ? 'removeFavorite' : 'addFavorite')}
        aria-pressed={isSaved}
      >
        <Bookmark size={16} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
      </Button>}
    </div>}
    <div className="flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center border border-[#4c5742] bg-[#293027] text-[#bdc99e]"><HardDriveDownload size={18}/></span>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex min-w-0 items-start gap-1">
          <AppTooltip content={title} className="min-w-0 flex-1"><div className="w-full"><h3 className="mb-0 min-h-[2.5rem] w-full line-clamp-2 font-display text-lg font-semibold leading-5 text-[#e2e4da]">{title}</h3></div></AppTooltip>
          {!showPreview && baselineInfo}
        </div>
        <AppTooltip content={subtitle} className="w-full"><div className="w-full"><p className="mb-0 w-full truncate text-xs text-[#bdc99e]">{subtitle}</p></div></AppTooltip>
      </div>
    </div>
    {entry.availability === 'missing' && (
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-amber-800/60 bg-amber-950/25 px-2.5 py-2 text-xs text-amber-100">
        <span role="status">{t('missingSkinBadge')}</span>
        {publication && onRedownload && <Button variant="secondary" size="sm" onClick={() => onRedownload(publication)}>
          <HardDriveDownload size={14} aria-hidden="true" />{t('libraryBackupRedownload')}
        </Button>}
        {redownloadError && publication?.langGroup === redownloadError.langGroup && <p className="m-0 basis-full" role="alert">{redownloadError.message}</p>}
      </div>
    )}
    {entry.availability === 'needsReview' && (
      <p className="mb-0 mt-3 border border-amber-800/60 bg-amber-950/25 px-2.5 py-2 text-xs text-amber-100" role="status">
        {t('skinInstallNeedsReview')}
      </p>
    )}
    <dl className="mb-0 mt-4 grid grid-cols-2 gap-3 border-t border-[#333a32] pt-3 text-xs">
      <AppTooltip content={entry.folderName}><div className="min-w-0"><dt className="flex items-center gap-1.5 text-[#90998a]"><FolderOpen size={13}/>{t('installedFolder')}</dt><dd className="mb-0 mt-1 truncate text-[#c5cbbb]">{entry.folderName}</dd></div></AppTooltip>
      <AppTooltip content={date}><div className="min-w-0"><dt className="flex items-center gap-1.5 text-[#90998a]"><CalendarDays size={13}/>{t(entry.item ? 'installedDate' : 'modifiedDate')}</dt><dd className="mb-0 mt-1 truncate text-[#c5cbbb]">{date}</dd></div></AppTooltip>
      <div className="min-w-0"><dt className="flex items-center gap-1.5 text-[#90998a]"><FileArchive size={13}/>{t('files')}</dt><dd className="mb-0 mt-1 truncate text-[#c5cbbb]">{t('installedFiles', { count: entry.fileCount })}</dd></div>
      <div className="min-w-0"><dt className="flex items-center gap-1.5 text-[#90998a]"><HardDriveDownload size={13}/>{t('installedSize')}</dt><dd className="mb-0 mt-1 truncate text-[#c5cbbb]">{formatFileSize(entry.sizeBytes, locale)}</dd></div>
    </dl>
    <AppTooltip content={entry.path} className="mb-3 mt-3"><p className="mb-0 w-full break-all border border-[#343b32] bg-[#1b201b] p-2 text-[11px] leading-4 text-[#9fa899]">{truncateMiddle(entry.path, 72)}</p></AppTooltip>
    <div className="mt-auto flex items-center gap-2 pt-1">
      {publication ? (
        <>
          <Button variant="secondary" size="sm" className="flex-1 justify-center" onClick={() => onOpen(publication)} aria-label={t('viewPostAria', { title })}>
            <span>{t('viewPost')}</span>
            <ExternalLink size={13} aria-hidden="true" />
          </Button>
        </>
      ) : (
        <span className="inline-flex min-h-8 flex-1 items-center justify-center gap-2 border border-[#394136] bg-[#20261f] px-2.5 py-1 text-xs text-[#9fa896]">
          {t('installedExternalBadge')}
          <AppTooltip content={t('externalSkinInfo')}>
            <span className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive" tabIndex={0} aria-label={t('externalSkinInfo')}>
              <Info size={14} aria-hidden="true" />
            </span>
          </AppTooltip>
        </span>
      )}
      {entry.externalPublication && onUnlinkPublication && (
        <AppTooltip content={t('externalSkinUnlink')} align="end">
          <Button variant="quiet" size="sm" onClick={() => onUnlinkPublication(entry)} aria-label={t('externalSkinUnlinkAria', { name: entry.folderName })}>
            <Unlink size={14} aria-hidden="true" />
          </Button>
        </AppTooltip>
      )}
      {entry.availability === 'missing' ? (
        <AppTooltip content={t('removeMissingSkinAction')} align="end">
          <Button variant="danger" size="sm" onClick={() => onRemoveFromLibrary?.(entry)} aria-label={t('removeMissingSkinActionAria', { name: entry.folderName })}>
            <Trash2 size={14} aria-hidden="true" />
          </Button>
        </AppTooltip>
      ) : entry.availability === 'needsReview' ? (
        <span className="inline-flex min-h-8 flex-1 items-center justify-center border border-amber-800/60 px-2.5 py-1 text-xs text-amber-100">{t('skinInstallNeedsReview')}</span>
      ) : (
        <AppTooltip content={t('uninstallSkin')} align="end">
          <Button variant="danger" size="sm" onClick={() => onUninstall(entry)} aria-label={t('uninstallSkinAria', { name: title })}>
            <Trash2 size={14} aria-hidden="true" />
          </Button>
        </AppTooltip>
      )}
    </div>
  </article>
}

