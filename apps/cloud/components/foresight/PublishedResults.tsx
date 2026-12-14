import { PUBLISHED } from './bench-data';

/** F1 results other teams published for large general models and guards (their setups, not our harness). */
export function PublishedResults() {
  return (
    <div className="pr-pub">
      <div className="gc-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Model <small>source</small></th>
              {PUBLISHED.cols.map((c) => <th key={c} scope="col">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {PUBLISHED.rows.map((r) => (
              <tr key={r.model} className={r.us ? 'is-us' : ''}>
                <th scope="row">{r.model}<small>{r.src}</small></th>
                {r.v.map((v, i) => <td key={i}>{v === null ? '—' : v.toFixed(1)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="gc-key">{PUBLISHED.note}</p>
    </div>
  );
}
