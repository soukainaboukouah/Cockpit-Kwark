import { Link } from 'react-router-dom'
import { Card } from '../components/ui'

/** Mention d'information RGPD (courte) liée à la case à cocher du helpdesk. */
export function RgpdPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl">Mention RGPD</h1>
        <p className="mt-1.5 text-sm text-muted">Comment sont utilisées les données saisies dans le helpdesk.</p>
      </header>
      <Card padding="lg" className="space-y-5 text-sm leading-relaxed">
        <section>
          <h2 className="text-base">Qui est responsable de ces données ?</h2>
          <p className="mt-1">Kwark Éducation, via l’équipe qui gère le projet auquel se rapporte votre demande.</p>
        </section>
        <section>
          <h2 className="text-base">Quelles données, et pourquoi ?</h2>
          <p className="mt-1">
            Votre nom, votre adresse e-mail et le contenu de votre demande (titre et description) sont enregistrés pour une seule finalité :
            traiter votre demande et vous répondre. La date à laquelle vous avez accepté cette mention est conservée comme preuve.
          </p>
        </section>
        <section>
          <h2 className="text-base">Qui peut les voir ?</h2>
          <p className="mt-1">
            Les membres de l’équipe du projet concerné et les administrateurs de Cockpit Kwark. Vos données ne sont ni vendues ni utilisées
            pour de la publicité.
          </p>
        </section>
        <section>
          <h2 className="text-base">Combien de temps sont-elles conservées ?</h2>
          <p className="mt-1">Le temps nécessaire au traitement de votre demande, puis selon les règles de conservation de Kwark Éducation.</p>
        </section>
        <section>
          <h2 className="text-base">Vos droits</h2>
          <p className="mt-1">
            Vous pouvez demander l’accès à vos données, leur rectification ou leur suppression, et retirer votre consentement, en
            répondant à l’e-mail de l’équipe qui a traité votre demande.
          </p>
        </section>
      </Card>
      <Link to="/helpdesk" className="inline-block text-sm font-semibold text-periwinkle-pressed underline-offset-2 hover:underline">
        ← Retour au helpdesk
      </Link>
    </div>
  )
}
