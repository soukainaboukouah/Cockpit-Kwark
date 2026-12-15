import type { ReactNode } from 'react'
import { useId } from 'react'
import { Card } from '../ui'

/**
 * Cadre d'un graphique accessible : titre explicite, description, résumé pour les lecteurs d'écran,
 * le graphique, et les mêmes données sous forme de tableau (pour tout le monde, repliées par défaut).
 */
export function ChartCard({
  title,
  description,
  summary,
  table,
  children,
  className,
}: {
  title: string
  description: string
  /** Phrase(s) lues par les lecteurs d'écran : l'essentiel du graphique en texte. */
  summary: string
  /** Contenu du tableau de données (thead + tbody). */
  table: ReactNode
  children: ReactNode
  className?: string
}) {
  const id = useId()
  return (
    <Card className={className}>
      <figure aria-labelledby={`${id}-title`} className="m-0">
        <figcaption>
          <h2 id={`${id}-title`} className="text-lg">
            {title}
          </h2>
          <p className="mt-0.5 text-sm text-muted">{description}</p>
        </figcaption>
        <p className="sr-only">{summary}</p>
        <div className="mt-4">{children}</div>
        <details className="mt-4 text-sm">
          <summary className="inline-block cursor-pointer rounded-field py-1 font-semibold text-periwinkle-pressed hover:underline">
            Afficher les données sous forme de tableau
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{title}</caption>
              {table}
            </table>
          </div>
        </details>
      </figure>
    </Card>
  )
}
