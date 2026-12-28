import { ItemsPanel } from './features/items';

export function App() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-10">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          React + GAS Starter Template
        </h1>
        <p className="mt-1 text-sm text-slate-700">
          TanStack Query + Google Apps Script Web App API + Google Sheets
        </p>
      </header>

      <main className="space-y-8">
        <ItemsPanel />
      </main>
    </div>
  );
}

export default App;
