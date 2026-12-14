import { supabaseConfigError } from './lib/supabase'

export default function App() {
  return (
    <main className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200">
        <h1 className="text-2xl font-semibold">Cockpit Kwark</h1>
        <p className="mt-2 text-slate-600">Helpdesk et pilotage de projets de Kwark Éducation.</p>
        {supabaseConfigError ? (
          <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{supabaseConfigError}</p>
        ) : (
          <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">Connexion à Supabase configurée.</p>
        )}
      </div>
    </main>
  )
}
