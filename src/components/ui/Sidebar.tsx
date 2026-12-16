import { LogOut, X, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { avatarTone, initialsOf } from './Avatar'
import { cx } from './cx'
import { BrandLogo } from './Logo'

export interface SidebarItem {
  label: string
  /** Lien de navigation. Sans `to`, l'élément est une simple maquette (voir `active`). */
  to?: string
  /** Le lien n'est actif que sur l'adresse exacte (utile pour « Projets » qui a des sous-pages). */
  end?: boolean
  icon?: LucideIcon
  /** Pastille de couleur à la place de l'icône (liste « MES PROJETS »), ex. « bg-periwinkle ». */
  dotClass?: string
  badge?: ReactNode
  /** Force l'état actif (page /design-system ; ou fiche ticket ouverte depuis « Mon travail »). Sans valeur, l'adresse décide. */
  active?: boolean
}

export interface SidebarSection {
  title: string
  items: SidebarItem[]
}

const baseItem = 'relative flex items-center gap-3 rounded-field px-3 py-2 text-sm font-semibold transition-colors'
const activeItem = 'bg-navy-active text-white'
const idleItem = 'text-on-navy hover:bg-navy-active/60 hover:text-white'

function ItemContent({ item, active }: { item: SidebarItem; active: boolean }) {
  const Icon = item.icon
  return (
    <>
      {active && <span aria-hidden="true" className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full bg-mint" />}
      {Icon && <Icon className={cx('h-[18px] w-[18px] shrink-0', active && 'text-mint')} aria-hidden="true" />}
      {item.dotClass && <span aria-hidden="true" className={cx('mx-1 h-2 w-2 shrink-0 rounded-full', item.dotClass)} />}
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.badge}
    </>
  )
}

/** Menu latéral navy : logo, sections, carte utilisateur. */
export function Sidebar({
  sections,
  user,
  profileTo,
  onSignOut,
  signingOut = false,
  onNavigate,
  onClose,
  className,
}: {
  sections: SidebarSection[]
  user: { name: string; role: string }
  /** Si fourni, la carte utilisateur (initiales + nom) ouvre cette page (« Mon profil »). */
  profileTo?: string
  onSignOut?: () => void
  signingOut?: boolean
  /** Appelé au clic sur un lien (sert à refermer le menu sur mobile). */
  onNavigate?: () => void
  /** Si fourni, affiche un bouton « Fermer » (menu mobile). */
  onClose?: () => void
  className?: string
}) {
  return (
    <div className={cx('on-navy flex h-full flex-col bg-navy', className)}>
      <div className="flex items-center gap-3 px-5 pt-6 pb-4">
        <BrandLogo size={36} />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-base font-bold tracking-tight text-white">Cockpit</p>
          <p className="text-xs font-medium text-on-navy">Kwark</p>
        </div>
        {onClose && (
          <button onClick={onClose} aria-label="Fermer le menu" className="rounded-field p-1.5 text-on-navy hover:bg-navy-active hover:text-white">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <nav aria-label="Menu principal" className="flex-1 space-y-6 overflow-y-auto px-3 py-3">
        {sections
          .filter((s) => s.items.length > 0)
          .map((section) => (
            <div key={section.title}>
              <p className="px-3 pb-2 text-[11px] font-semibold tracking-[0.14em] text-on-navy uppercase">{section.title}</p>
              <ul className="space-y-1">
                {section.items.map((item) => (
                  <li key={item.to ?? item.label}>
                    {item.to && item.active !== undefined ? (
                      // Surbrillance imposée (ex. fiche ticket ouverte depuis « Mon travail ») : aria-current suit ce que l'on voit.
                      <Link to={item.to} onClick={onNavigate} aria-current={item.active ? 'page' : undefined} className={cx(baseItem, item.active ? activeItem : idleItem)}>
                        <ItemContent item={item} active={item.active} />
                      </Link>
                    ) : item.to ? (
                      <NavLink
                        to={item.to}
                        end={item.end}
                        onClick={onNavigate}
                        className={({ isActive }) => cx(baseItem, isActive ? activeItem : idleItem)}
                      >
                        {({ isActive }) => <ItemContent item={item} active={isActive} />}
                      </NavLink>
                    ) : (
                      <div className={cx(baseItem, item.active ? activeItem : idleItem)} aria-current={item.active ? 'page' : undefined}>
                        <ItemContent item={item} active={!!item.active} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </nav>

      <div className="p-3">
        <div className="flex items-center gap-1 rounded-card bg-navy-active px-2 py-2">
          {(() => {
            const identity = (
              <>
                <span
                  aria-hidden="true"
                  className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold', avatarTone(user.name))}
                >
                  {initialsOf(user.name)}
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-sm font-semibold text-white">{user.name}</span>
                  <span className="block truncate text-xs text-on-navy">{user.role}</span>
                  {profileTo && <span className="sr-only">, ouvrir mon profil</span>}
                </span>
              </>
            )
            const identityClass = 'flex min-w-0 flex-1 items-center gap-3 rounded-field px-1 py-1'
            return profileTo ? (
              <NavLink
                to={profileTo}
                onClick={onNavigate}
                className={({ isActive }) => cx(identityClass, isActive ? 'bg-navy' : 'hover:bg-navy')}
              >
                {identity}
              </NavLink>
            ) : (
              <div className={identityClass}>{identity}</div>
            )
          })()}
          {onSignOut && (
            <button
              onClick={onSignOut}
              disabled={signingOut}
              aria-label="Se déconnecter"
              title="Se déconnecter"
              className="rounded-field p-2 text-on-navy hover:bg-navy hover:text-white disabled:opacity-60"
            >
              <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
