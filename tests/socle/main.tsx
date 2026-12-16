/*
 * Page de test des composants de base (Menu, Toast, Popover, Panneau latéral…).
 * Elle n'a besoin ni de connexion ni de base de données : `npm run test:socle` la charge dans un vrai navigateur.
 * Elle n'est pas incluse dans l'application publiée (seul index.html l'est).
 */
import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import '../../src/index.css'
import { Button, Menu, Modal, ToastProvider, useToast } from '../../src/components/ui'
import { SocleSections } from '../../src/pages/design-system/SocleSections'

function Extra() {
  const [open, setOpen] = useState(false)
  const toast = useToast()
  useEffect(() => {
    ;(window as unknown as { __toast: typeof toast }).__toast = toast
  })
  return (
    <div className="mt-12">
      <Button onClick={() => setOpen(true)}>Ouvrir la fenêtre test</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Fenêtre test">
        <Menu label="Menu dans la fenêtre" items={[{ label: 'Premier', onSelect: () => undefined }, { label: 'Supprimer', danger: true, onSelect: () => undefined }]} />
      </Modal>
      <div style={{ height: 1400 }} />
      <div className="flex justify-end">
        <Menu label="Menu en bas à droite" items={[{ label: 'Premier choix', onSelect: () => undefined }, { label: 'Deuxième choix', onSelect: () => undefined }, { label: 'Supprimer', danger: true, onSelect: () => undefined }]} />
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <ToastProvider>
    <div className="mx-auto max-w-5xl px-4 py-8">
      <SocleSections />
      <Extra />
    </div>
  </ToastProvider>,
)
