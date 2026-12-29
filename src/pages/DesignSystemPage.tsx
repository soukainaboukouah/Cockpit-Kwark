import { ArrowLeft, Flag, Inbox, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Alert,
  Avatar,
  Badge,
  BrandLogo,
  Button,
  Card,
  Checkbox,
  ConfirmModal,
  EmptyState,
  Input,
  Loader,
  Modal,
  NotificationBellView,
  PageHeader,
  ISSUE_TYPE_CONFIG,
  IssueTypeBadge,
  PointsBadge,
  PRIORITY_CONFIG,
  PriorityBadge,
  Select,
  DatePicker,
  Sidebar,
  STATUS_CONFIG,
  StatusBadge,
  Tabs,
  Textarea,
  type NotificationItem,
  type SidebarSection,
  type TicketPriority,
  type TicketStatus,
} from '../components/ui'
import { NAV_ICONS } from '../lib/navIcons'
import { FilterPill } from '../components/tickets/ProjectToolbar'
import { PRIORITY_SELECT, STATUS_SELECT } from '../lib/tickets'
import type { IssueType } from '../types'
import { Section } from './design-system/Section'
import { SocleSections } from './design-system/SocleSections'

const DEMO_NOTIFICATIONS: NotificationItem[] = [
  { id: '1', message: 'Nouvelle demande #1042 (GoodGrades) : Impossible d’exporter les notes', createdAt: new Date(Date.now() - 2 * 60000).toISOString(), read: false },
  { id: '2', message: 'Nouvelle demande #1041 (KBoard) : Accès refusé à la feuille de temps', createdAt: new Date(Date.now() - 3 * 3600000).toISOString(), read: false },
  { id: '3', message: 'Nouvelle demande #1038 (GoodGrades) : Question sur la correction', createdAt: new Date(Date.now() - 30 * 3600000).toISOString(), read: true },
]

const BRAND_COLORS = [
  { name: 'Navy', token: 'navy', hex: '#000E2B', use: 'Sidebar, titres' },
  { name: 'Periwinkle', token: 'periwinkle', hex: '#6580F7', use: 'Décoratif uniquement' },
  { name: 'Periwinkle survol', token: 'periwinkle-hover', hex: '#5570F0', use: 'Décoratif uniquement' },
  { name: 'Action', token: 'action', hex: '#3D57D9', use: 'Boutons principaux, liens' },
  { name: 'Action survol / clic', token: 'action-hover', hex: '#2E46B8', use: 'Survol et clic des boutons' },
  { name: 'Periwinkle doux', token: 'periwinkle-soft', hex: '#E4E8FD', use: 'Fonds doux' },
  { name: 'Lavande', token: 'lavender', hex: '#97A5F2', use: 'Accent secondaire' },
  { name: 'Ciel', token: 'sky', hex: '#A1CAE8', use: 'Accent secondaire' },
  { name: 'Menthe', token: 'mint', hex: '#6EE5C2', use: 'Actif, accents sur navy' },
  { name: 'Navy actif', token: 'navy-active', hex: '#16264F', use: 'Élément actif de la sidebar' },
]
const SURFACE_COLORS = [
  { name: 'Fond de page', token: 'page', hex: '#F7F9FC', use: 'Arrière-plan' },
  { name: 'Bordure de carte', token: 'line', hex: '#E1E7F1', use: 'Cartes, tableaux' },
  { name: 'Séparateur', token: 'divider', hex: '#C9D3E4', use: 'Séparateurs, bordures de cartes' },
  { name: 'Contour des champs', token: 'field', hex: '#8794AE', use: 'Champs de saisie (3,05:1)' },
  { name: 'Texte', token: 'ink', hex: '#101A33', use: 'Corps de texte' },
  { name: 'Texte secondaire', token: 'muted', hex: '#4A5468', use: 'Aides, légendes' },
  { name: 'Secondaire sur navy', token: 'on-navy', hex: '#AEB8D4', use: 'Texte sur fond navy' },
]
const STATE_COLORS = [
  { name: 'Succès', token: 'success', hex: '#1FB57E', use: 'Pastilles, icônes' },
  { name: 'Alerte', token: 'warning', hex: '#E8A13B', use: 'Pastilles, icônes' },
  { name: 'Erreur', token: 'danger', hex: '#E5484D', use: 'Pastilles, bordures' },
  { name: 'Succès (texte)', token: 'success-ink', hex: '#0B6B47', use: 'Texte sur fond clair' },
  { name: 'Alerte (texte)', token: 'warning-ink', hex: '#8A5A12', use: 'Texte sur fond clair' },
  { name: 'Erreur (texte)', token: 'danger-ink', hex: '#B4232A', use: 'Texte sur fond clair' },
]

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** Texte blanc seulement si son contraste avec la couleur atteint 4,5:1 (WCAG AA) ; sinon texte navy. */
function isDark(hex: string) {
  return 1.05 / (luminance(hex) + 0.05) >= 4.5
}

function Swatches({ colors }: { colors: typeof BRAND_COLORS }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
      {colors.map((c) => (
        <div key={c.token} className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
          <div
            className={`flex h-16 items-end p-3 text-xs font-semibold ${isDark(c.hex) ? 'text-white' : 'text-navy'}`}
            style={{ backgroundColor: c.hex }}
          >
            {c.hex}
          </div>
          <div className="p-3">
            <p className="text-sm font-semibold text-ink">{c.name}</p>
            <p className="text-xs text-muted">{c.use}</p>
            <p className="mt-1 font-mono text-[11px] text-muted">{c.token}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

const DEMO_SECTIONS: SidebarSection[] = [
  {
    title: 'Pilotage',
    items: [
      { label: 'Tableau de bord', icon: NAV_ICONS['/tableau-de-bord'] },
      { label: 'Projets', icon: NAV_ICONS['/projets'], active: true },
      { label: 'Tickets', icon: NAV_ICONS['/tickets'], badge: <Badge tone="primary">12</Badge> },
      { label: 'Helpdesk', icon: NAV_ICONS['/helpdesk'] },
      { label: 'Ma feuille de temps', icon: NAV_ICONS['/feuille-de-temps'] },
    ],
  },
  {
    title: 'Mes projets',
    items: [
      { label: 'GoodGrades', dotClass: 'bg-mint' },
      { label: 'MetaKwark', dotClass: 'bg-lavender' },
      { label: 'Kwark LMS', dotClass: 'bg-sky' },
    ],
  },
]

/** Liste de choix : texte simple, pastilles de couleur (statut, priorité) et version compacte des filtres. */
function SelectDemo() {
  const [role, setRole] = useState('membre')
  const [status, setStatus] = useState('en_cours')
  const [priority, setPriority] = useState('haute')
  return (
    <>
      <Select
        label="Rôle"
        value={role}
        onChange={setRole}
        hint="Liste de choix du design system : flèches, première lettre, Échap."
        options={[
          { value: 'super_admin', label: 'Super admin' },
          { value: 'membre', label: 'Membre' },
          { value: 'collaborateur', label: 'Collaborateur' },
        ]}
      />
      <Select label="Statut (avec pastilles)" value={status} onChange={setStatus} options={STATUS_SELECT} />
      <Select label="Priorité (version compacte, 36 px)" compact value={priority} onChange={setPriority} options={PRIORITY_SELECT} />
    </>
  )
}

/** Champ date : bouton « 16 déc. » qui ouvre le calendrier (flèches, Page haut / bas, Début / Fin). */
function DateDemo() {
  const [date, setDate] = useState('')
  return <DatePicker label="Échéance (calendrier)" value={date} onChange={setDate} clearable placeholder="Aucune" hint="Mois suivant : Page bas. Aujourd’hui et Effacer en bas du calendrier." />
}

/** Filtres en pastilles du backlog et du Kanban (la pastille se colore quand un filtre est actif). */
function PillDemo() {
  const [priority, setPriority] = useState('all')
  const [origin, setOrigin] = useState('helpdesk')
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterPill label="Priorité" value={priority} onChange={setPriority} options={[{ value: 'haute', label: 'Haute' }, { value: 'urgente', label: 'Urgente' }]} />
      <FilterPill label="Origine" value={origin} onChange={setOrigin} options={[{ value: 'interne', label: 'Interne' }, { value: 'helpdesk', label: 'Helpdesk' }]} />
    </div>
  )
}

export function DesignSystemPage() {
  const [modalOpen, setModalOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [tab, setTab] = useState<'backlog' | 'kanban'>('backlog')
  const [checked, setChecked] = useState(false)
  const [notifs, setNotifs] = useState<NotificationItem[]>(DEMO_NOTIFICATIONS)

  return (
    <div className="px-4 py-8 sm:px-10 sm:py-10">
    <div className="mx-auto max-w-page">
      <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-periwinkle-pressed hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour à l’application
      </Link>

      <div className="mt-6 flex items-center gap-4">
        <BrandLogo size={52} />
        <PageHeader
          eyebrow="Kwark Design System"
          title="Design system"
          description="Couleurs, typographie et composants de KBoard."
        />
      </div>

      {/* ------------------------------------------------------------------ */}
      <Section title="Couleurs" description="Chaque couleur est un token Tailwind (ex. bg-periwinkle, text-heading), défini dans src/index.css.">
        <h3 className="mb-3 text-sm">Marque</h3>
        <Swatches colors={BRAND_COLORS} />
        <h3 className="mt-8 mb-3 text-sm">Surfaces et texte</h3>
        <Swatches colors={SURFACE_COLORS} />
        <h3 className="mt-8 mb-3 text-sm">États</h3>
        <Swatches colors={STATE_COLORS} />
        <p className="mt-4 text-xs text-muted">
          Le periwinkle #6580F7 reste réservé aux accents décoratifs. Les couleurs d’état « vives » servent aux pastilles et icônes ; les versions « texte » garantissent un contraste
          d’au moins 4,5:1 (WCAG AA) sur fond clair.
        </p>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="Typographie" description="Yellix si elle est installée, sinon Inter (Google Fonts). Titres en gras, interlettrage -0,02 em.">
        <Card padding="lg" className="space-y-4">
          <h1 className="text-4xl">Titre de page — H1</h1>
          <h2 className="text-2xl">Titre de section — H2</h2>
          <h3 className="text-lg">Sous-titre — H3</h3>
          <p>Texte courant (#101A33). KBoard aide les équipes à piloter leurs projets et à répondre aux demandes.</p>
          <p className="text-sm text-muted">Texte secondaire (#4A5468) pour les descriptions, aides et légendes.</p>
          <p className="text-sm font-semibold">Libellé en semi-gras</p>
          <p className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">Surtitre en capitales</p>
          <p className="text-sm">
            Un <a href="#typo" className="font-semibold text-periwinkle-pressed hover:underline">lien</a> utilise le periwinkle « appuyé »
            pour rester lisible (5,9:1).
          </p>
        </Card>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="Boutons" description="Principal (fond #3D57D9, texte blanc 5,9:1), secondaire, fantôme. Rayon 10 px. Trois hauteurs seulement : 44 px (action principale), 36 px (secondaire, filtres, barres d’outils), 32 px (actions dans une ligne, onglets).">
        <Card padding="lg" className="space-y-6">
          <div className="flex flex-wrap items-center gap-4">
            <Button>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nouveau ticket
            </Button>
            <Button variant="secondary">Secondaire</Button>
            <Button variant="ghost">Fantôme</Button>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Button size="lg">44 px</Button>
            <Button size="md">36 px</Button>
            <Button size="sm">32 px</Button>
            <Button loading>Envoi…</Button>
            <Button disabled>Désactivé</Button>
            <Button variant="secondary" disabled>
              Désactivé
            </Button>
          </div>
        </Card>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="Champs" description="Rayon 10 px, contour #8794AE (3,05:1), libellé en semi-gras.">
        <Card padding="lg">
          <div className="grid gap-5 md:grid-cols-2">
            <Input label="Adresse e-mail" placeholder="prenom.nom@kwark.education" hint="Uniquement une adresse @kwark.education." />
            <Input label="Champ en erreur" defaultValue="externe@gmail.com" error="Seules les adresses @kwark.education sont acceptées." />
            <Input label="Champ désactivé" defaultValue="Non modifiable" disabled />
            <SelectDemo />
            <DateDemo />
            <Textarea className="md:col-span-2" label="Description" placeholder="Décrivez votre demande…" />
          </div>
        </Card>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="Backlog et retours (UX-3)" description="Filtres en pastilles, en-tête de groupe et bouton « Signaler ».">
        <Card padding="lg" className="space-y-6">
          <div>
            <p className="mb-3 text-sm font-semibold">Filtres en pastilles (36 px, rayon 999 px)</p>
            <PillDemo />
          </div>
          <div>
            <p className="mb-3 text-sm font-semibold">En-tête de groupe (« Mon travail », vue Liste)</p>
            <div className="flex min-h-8 items-center gap-2 rounded-field bg-page/60 px-3 text-sm font-semibold text-heading">
              <span className={`size-2.5 rounded-full ${STATUS_CONFIG.en_cours.dot}`} aria-hidden="true" />
              En cours
              <span className="font-normal text-muted">2 tickets · 4 h prévues</span>
            </div>
          </div>
          <div>
            <p className="mb-3 text-sm font-semibold">Bouton « Signaler » (fixé en bas à droite des pages connectées)</p>
            <span className="inline-flex min-h-11 items-center gap-2 rounded-badge bg-floating px-4 text-sm font-semibold text-white shadow-dialog">
              <Flag className="size-4" aria-hidden="true" />
              Signaler
            </span>
          </div>
        </Card>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="Badges" description="Statuts et priorités, prêts pour l’étape Tickets. Rayon 999 px.">
        <Card padding="lg" className="space-y-6">
          <div>
            <p className="mb-3 text-sm font-semibold">Statuts</p>
            <div className="flex flex-wrap gap-3">
              {(Object.keys(STATUS_CONFIG) as TicketStatus[]).map((s) => (
                <StatusBadge key={s} status={s} />
              ))}
            </div>
          </div>
          <div>
            <p className="mb-3 text-sm font-semibold">Priorités</p>
            <div className="flex flex-wrap gap-3">
              {(Object.keys(PRIORITY_CONFIG) as TicketPriority[]).map((p) => (
                <PriorityBadge key={p} priority={p} />
              ))}
            </div>
          </div>
          <div>
            <p className="mb-3 text-sm font-semibold">Types de ticket et story points</p>
            <div className="flex flex-wrap gap-3">
              {(Object.keys(ISSUE_TYPE_CONFIG) as IssueType[]).map((t) => (
                <IssueTypeBadge key={t} type={t} />
              ))}
              <PointsBadge points={5} />
            </div>
          </div>
          <div>
            <p className="mb-3 text-sm font-semibold">Badges génériques</p>
            <div className="flex flex-wrap gap-3">
              <Badge>Neutre</Badge>
              <Badge tone="primary">Principal</Badge>
              <Badge tone="success">Succès</Badge>
              <Badge tone="warning">Alerte</Badge>
              <Badge tone="danger">Erreur</Badge>
            </div>
          </div>
        </Card>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="Cartes, alertes et états">
        <div className="grid gap-5 md:grid-cols-2">
          <Card>
            <p className="text-sm font-semibold text-muted">Tickets ouverts</p>
            <p className="mt-2 text-4xl font-bold tracking-tight text-heading">18</p>
            <p className="mt-1 text-xs text-muted">À faire + en cours + bloqués</p>
          </Card>
          <div className="space-y-3">
            <Alert tone="info">Information : le lien est valable 1 heure.</Alert>
            <Alert tone="success">Succès : modifications enregistrées.</Alert>
            <Alert tone="warning">Attention : vous modifiez votre propre rôle.</Alert>
            <Alert tone="error">Erreur : e-mail ou mot de passe incorrect.</Alert>
          </div>
        </div>
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <EmptyState
            icon={Inbox}
            title="Aucune demande"
            description="Les demandes envoyées via le helpdesk apparaîtront ici."
            action={<Button variant="secondary">Créer une demande</Button>}
          />
          <Card className="flex items-center justify-center">
            <Loader label="Chargement des utilisateurs…" />
          </Card>
        </div>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="En-tête de page et fenêtre modale">
        <Card padding="lg" className="space-y-6">
          <PageHeader
            eyebrow="Projets / GoodGrades"
            title="GoodGrades"
            description="Correction de copies par l’IA · 4 membres · 18 tickets ouverts"
            actions={<Button>Nouveau ticket</Button>}
          />
          <div>
            <Button variant="secondary" onClick={() => setModalOpen(true)}>
              Ouvrir une fenêtre modale
            </Button>
          </div>
        </Card>
        <Modal title="Exemple de fenêtre" open={modalOpen} onClose={() => setModalOpen(false)}>
          <p className="text-sm text-muted">Échap ou le bouton « Fermer » referme la fenêtre. Le focus clavier y reste visible.</p>
          <div className="mt-5 flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button onClick={() => setModalOpen(false)}>Confirmer</Button>
          </div>
        </Modal>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="Avatars, onglets et cases à cocher" description="Initiales en pastille (le nom complet est lu par les lecteurs d’écran), onglets au clavier (flèches), case à cocher avec libellé cliquable.">
        <Card padding="lg" className="space-y-6">
          <div className="flex flex-wrap items-center gap-4">
            <Avatar name="Soukaina Boukouah" size={24} />
            <Avatar name="Soukaina Boukouah" />
            <Avatar name="Steve Laroche" size={40} />
            <Avatar name="Chloé" size={48} />
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold text-ink">Couleur stable par personne (7 teintes douces, texte foncé, contraste AA)</p>
            <div className="flex flex-wrap items-center gap-3">
              {['Amel Benali', 'Bruno Colin', 'Chloé Durand', 'David Evrard', 'Emma Fabre', 'Farid Gauthier', 'Gaëlle Henry', 'Hugo Imbert'].map((n) => (
                <Avatar key={n} name={n} size={36} />
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">La couleur vient du nom : une même personne a la même couleur dans le menu, les tickets, le Kanban et les commentaires.</p>
          </div>
          <Tabs
            label="Exemple d’onglets"
            controls={false}
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'backlog', label: 'Backlog', count: 12 },
              { id: 'kanban', label: 'Kanban' },
            ]}
          />
          <Checkbox
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            label="J’accepte que mes données soient utilisées pour traiter ma demande."
          />
          <Checkbox label="Case en erreur" error="Vous devez accepter pour continuer." defaultChecked={false} />
        </Card>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="Confirmation et bouton de suppression" description="Avant toute action importante (archivage, suppression). Bouton danger : fond #B4232A, texte blanc 6,5:1.">
        <Card padding="lg" className="flex flex-wrap items-center gap-3">
          <Button variant="danger" onClick={() => setConfirmOpen(true)}>
            Supprimer le ticket
          </Button>
        </Card>
        <ConfirmModal
          open={confirmOpen}
          title="Supprimer le ticket #1042 ?"
          confirmLabel="Supprimer"
          danger
          onConfirm={async () => undefined}
          onClose={() => setConfirmOpen(false)}
        >
          Le ticket et tous ses commentaires seront supprimés définitivement.
        </ConfirmModal>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="Cloche de notifications" description="Compteur de non-lues (texte blanc sur #B4232A, 6,5:1), liste déroulante, « Tout marquer comme lu ». Dans l’application, elle se met à jour en temps réel.">
        <Card padding="lg" className="flex min-h-80 items-start justify-end">
          <NotificationBellView
            items={notifs}
            unreadCount={notifs.filter((n) => !n.read).length}
            onSelect={(id) => setNotifs((l) => l.map((n) => (n.id === id ? { ...n, read: true } : n)))}
            onMarkAllRead={() => setNotifs((l) => l.map((n) => ({ ...n, read: true })))}
          />
        </Card>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <SocleSections />

      {/* ------------------------------------------------------------------ */}
      <Section title="Menu latéral" description="Logo dégradé menthe → periwinkle, élément actif avec barre menthe, carte utilisateur en bas.">
        <div className="h-[600px] w-64 overflow-hidden rounded-card border border-line shadow-card">
          <Sidebar sections={DEMO_SECTIONS} user={{ name: 'Soukaina B.', role: 'Super admin' }} onSignOut={() => undefined} />
        </div>
      </Section>

      {/* ------------------------------------------------------------------ */}
      <Section title="Rayons et ombres">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Champs', 'rounded-field', '10 px'],
            ['Boutons', 'rounded-button', '10 px'],
            ['Cartes', 'rounded-card', '20 px'],
            ['Badges', 'rounded-badge', '999 px'],
          ].map(([label, cls, px]) => (
            <div key={label} className="text-center">
              <div className={`mx-auto h-16 w-28 border border-divider bg-periwinkle-soft ${cls}`} />
              <p className="mt-2 text-sm font-semibold">{label}</p>
              <p className="text-xs text-muted">{px}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <div className="rounded-card bg-surface p-5 shadow-card">
            <p className="text-sm font-semibold">Ombre de carte</p>
            <p className="font-mono text-xs text-muted">0 2px 8px rgba(0,14,43,0.06)</p>
          </div>
          <div className="rounded-card bg-surface p-5 shadow-primary">
            <p className="text-sm font-semibold">Ombre du bouton principal</p>
            <p className="font-mono text-xs text-muted">0 12px 32px rgba(101,128,247,0.28)</p>
          </div>
        </div>
      </Section>
    </div>
    </div>
  )
}
