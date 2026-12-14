export function ComingSoonPage({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
      <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
        <p className="text-lg font-medium text-slate-800">Bientôt disponible</p>
        <p className="mt-1 text-sm text-slate-500">Cette page est en cours de construction.</p>
      </div>
    </div>
  )
}
