import { Copy, ExternalLink, Inbox, Trash2, UserPlus, Clock, ChevronDown } from 'lucide-react'
import { useRef, useState } from 'react'
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorState,
  Input,
  Menu,
  Popover,
  SkeletonRows,
  STATUS_CONFIG,
  Textarea,
  useToast,
  type MenuEntry,
  type TicketStatus,
} from '../../components/ui'
import { AssigneeControl } from '../../components/tickets/AssigneeControl'
import { Section } from './Section'

const STATUS_ORDER: TicketStatus[] = ['a_faire', 'en_cours', 'bloque', 'fait']

/** Composants de base : toasts, menus déroulants, popover, panneau latéral, états de chargement. */
export function SocleSections() {
  const toast = useToast()
  const [status, setStatus] = useState<TicketStatus>('en_cours')
  const [popoverOpen, setPopoverOpen] = useState(false)
  const popoverAnchor = useRef<HTMLButtonElement>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [assignee, setAssignee] = useState<string | null>(null)

  const deleteDemo = () => {
    toast.success('Ticket #1628 placé dans la corbeille', {
      action: { label: 'Annuler', onClick: () => toast.success('Suppression annulée : le ticket #1628 est de retour.') },
    })
  }

  // Volontairement dans le désordre : le menu place « Supprimer » en dernier, après un séparateur.
  const rowMenu: MenuEntry[] = [
    { label: 'Supprimer le ticket', icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: deleteDemo },
    { label: 'Ouvrir', icon: <ExternalLink className="h-4 w-4" />, onSelect: () => toast.info('Ouverture du ticket (démonstration).') },
    { label: 'M’assigner', icon: <UserPlus className="h-4 w-4" />, onSelect: () => toast.success('Ticket assigné à vous.') },
    { label: 'Saisir du temps', icon: <Clock className="h-4 w-4" />, onSelect: () => setPopoverOpen(true) },
    { label: 'Copier le lien', icon: <Copy className="h-4 w-4" />, onSelect: () => toast.success('Lien copié.') },
    { label: 'Action indisponible', disabled: true, onSelect: () => undefined },
  ]

  const statusMenu: MenuEntry[] = STATUS_ORDER.map((s) => ({
    label: STATUS_CONFIG[s].label,
    checked: s === status,
    onSelect: () => {
      setStatus(s)
      toast.success(`Statut changé : ${STATUS_CONFIG[s].label}.`)
    },
  }))

  return (
    <>
      <Section
        title="Toasts"
        description="Confirmation brève en bas à droite (en bas de l’écran sur mobile). 5 s, ou 8 s avec une action et pour une erreur. Le minuteur s’arrête au survol et au clavier. Annoncé aux lecteurs d’écran ; l’erreur l’est immédiatement."
      >
        <Card padding="lg">
          <div className="flex flex-wrap gap-3">
            <Button onClick={deleteDemo}>Succès avec « Annuler »</Button>
            <Button variant="secondary" onClick={() => toast.success('Modifications enregistrées.')}>
              Succès simple
            </Button>
            <Button variant="secondary" onClick={() => toast.info('La synchronisation démarre dans un instant.')}>
              Information
            </Button>
            <Button variant="secondary" onClick={() => toast.error('Impossible d’enregistrer. Vérifiez votre connexion puis réessayez.')}>
              Erreur
            </Button>
          </div>
          <p className="mt-4 text-xs text-muted">Succès et information : texte blanc sur navy (19,1:1), action en menthe (12,4:1). Erreur : texte blanc sur #B4232A (6,5:1).</p>
        </Card>
      </Section>

      <Section
        title="Menu déroulant"
        description="Le menu « ⋯ » d’une ligne et le menu de choix (statut, assigné). Flèches, Début, Fin, première lettre ; Échap ferme et rend le focus au bouton. L’action dangereuse passe toujours en dernier, après un séparateur."
      >
        <Card padding="lg">
          <div className="flex flex-wrap items-center gap-8">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold">Menu « ⋯ »</span>
              <Menu label="Actions du ticket #1628" items={rowMenu} />
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold">Choix du statut</span>
              <Menu
                label="Changer le statut"
                items={statusMenu}
                align="start"
                trigger={(props) => (
                  <button
                    {...props}
                    type="button"
                    className="inline-flex min-h-9 items-center gap-2 rounded-field border border-field bg-surface px-3 text-sm font-semibold text-ink hover:border-muted"
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${STATUS_CONFIG[status].dot}`} aria-hidden="true" />
                    {STATUS_CONFIG[status].label}
                    <ChevronDown className="h-4 w-4 text-muted" aria-hidden="true" />
                  </button>
                )}
              />
            </div>
          </div>
        </Card>
      </Section>

      <Section
        title="Popover"
        description="Petit panneau sous un bouton ou une case (saisie de temps, commentaire). Non modal : Échap ou un clic en dehors le ferme et le focus revient au bouton."
      >
        <Card padding="lg">
          <Button ref={popoverAnchor} variant="secondary" aria-expanded={popoverOpen} aria-haspopup="dialog" onClick={() => setPopoverOpen((o) => !o)}>
            <Clock className="h-4 w-4" aria-hidden="true" /> Saisir du temps
          </Button>
          <Popover open={popoverOpen} onClose={() => setPopoverOpen(false)} anchorRef={popoverAnchor} label="Saisir du temps">
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                setPopoverOpen(false)
                toast.success('2 h ajoutées à votre feuille de temps.')
              }}
            >
              <Input label="Durée" placeholder="1,5 ou 1h30" hint="Par pas de 15 minutes." defaultValue="2h" />
              <Input label="Commentaire (facultatif)" />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setPopoverOpen(false)}>
                  Annuler
                </Button>
                <Button size="sm" type="submit">
                  Enregistrer
                </Button>
              </div>
            </form>
          </Popover>
        </Card>
      </Section>

      <Section
        title="Panneau latéral"
        description="Panneau de 560 px à droite pour les formulaires longs (« Ajouter une ligne », « Signaler »). En-tête et pied fixes, le contenu défile, focus piégé, Échap ferme."
      >
        <Card padding="lg">
          <Button onClick={() => setDrawerOpen(true)}>Ouvrir le panneau</Button>
          <Drawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            title="Ajouter une ligne"
            subtitle="Semaine 51 · 14 – 20 déc."
            footer={
              <>
                <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
                  Annuler
                </Button>
                <Button
                  onClick={() => {
                    setDrawerOpen(false)
                    toast.success('Ligne ajoutée.')
                  }}
                >
                  Ajouter la ligne
                </Button>
              </>
            }
          >
            <div className="space-y-5">
              <Input label="Libellé" placeholder="Ex. Comité de pilotage GoodGrades" autoFocus />
              <Input label="Client / partenaire" hint="Facultatif." />
              <Textarea label="Notes" rows={5} />
              {Array.from({ length: 6 }, (_, i) => (
                <Input key={i} label={`Champ de démonstration ${i + 1}`} />
              ))}
            </div>
          </Drawer>
        </Card>
      </Section>

      <Section
        title="Assignation en un clic et fil d’Ariane"
        description="Même commande d’assignation partout (liste, backlog, Kanban, fiche, Mon travail) : « M’assigner » quand personne n’est assigné, ma croix « Me retirer » quand c’est moi (visible au survol et au clavier), nom court « Prénom N. » pour les autres ; la flèche ne sert qu’à choisir quelqu’un d’autre. Le fil d’Ariane montre d’où l’on vient."
      >
        <Card padding="lg" className="space-y-5">
          <div className="flex flex-wrap items-center gap-6">
            <AssigneeControl
              ticketNumber={1863}
              assigneeId={assignee}
              assigneeName={assignee === 'me' ? 'Léa Martin' : assignee ? 'Karim Benali' : null}
              meId="me"
              members={[
                { id: 'me', full_name: 'Léa Martin', email: 'lea@kwark.education' },
                { id: 'k', full_name: 'Karim Benali', email: 'karim@kwark.education' },
              ]}
              onAssign={setAssignee}
            />
            <p className="text-sm text-muted">Essayez : M’assigner, la croix sur l’avatar, puis la flèche.</p>
          </div>
          <nav aria-label="Exemple de fil d’Ariane">
            <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
              <li><span className="font-semibold text-periwinkle-pressed">Projets</span></li>
              <li className="flex items-center gap-1.5"><span aria-hidden="true">›</span><span className="font-semibold text-periwinkle-pressed">GoodGrades</span></li>
              <li className="flex items-center gap-1.5"><span aria-hidden="true">›</span><span className="font-semibold text-heading" aria-current="page">#1863</span></li>
            </ol>
          </nav>
        </Card>
      </Section>

      <Section
        title="Chargement, erreur, vide"
        description="Les trois états de tout écran qui charge des données : un squelette pendant l’attente, un message compréhensible avec « Réessayer » en cas d’erreur, un texte d’aide avec une action quand il n’y a rien."
      >
        <div className="grid gap-5 lg:grid-cols-3">
          <Card padding="lg">
            <p className="mb-3 text-sm font-semibold">Chargement</p>
            <SkeletonRows rows={4} label="Chargement des tickets…" />
          </Card>
          <ErrorState
            retrying={retrying}
            onRetry={() => {
              setRetrying(true)
              window.setTimeout(() => setRetrying(false), 1200)
            }}
          />
          <EmptyState
            icon={Inbox}
            title="Aucun ticket pour l’instant"
            description="Créez le premier ticket de ce projet."
            action={<Button size="sm">+ Nouveau ticket</Button>}
          />
        </div>
      </Section>
    </>
  )
}
