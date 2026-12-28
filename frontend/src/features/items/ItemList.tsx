import { useItems } from './useItems';

export function ItemList() {
  const { data: items, isPending, fetchStatus, isError, error } = useItems();
  // A first load that cannot start (browser offline) is pending but not fetching: it is neither
  // "loading" nor "empty", so it gets its own status instead of a false "No items found."
  const isWaitingForNetwork = isPending && fetchStatus === 'paused';
  const isLoading = isPending && !isWaitingForNetwork;

  return (
    <section
      aria-labelledby="items-heading"
      aria-busy={isLoading}
      className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs"
    >
      <h2 id="items-heading" className="mb-3 text-base font-semibold text-slate-900">
        Items
      </h2>

      {isLoading && (
        <p role="status" aria-live="polite" className="text-sm text-slate-700">
          Loading items...
        </p>
      )}

      {isWaitingForNetwork && (
        <p role="status" aria-live="polite" className="text-sm text-slate-700">
          Waiting for a network connection to load items...
        </p>
      )}

      {isError && (
        <div
          role="alert"
          className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {items ? 'Failed to refresh items' : 'Failed to load items'}: {error.message}
        </div>
      )}

      {items?.length === 0 && <p className="text-sm text-slate-700">No items found.</p>}

      {items && items.length > 0 && (
        <ul className="divide-y divide-slate-200">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 break-words">
                <span className="font-mono text-xs font-medium text-slate-700">{item.code}</span>
                <span className="font-medium text-slate-900">{item.name}</span>
              </div>
              <span className="text-xs text-slate-600">{item.createdAt}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
