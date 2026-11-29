import type { ExhibitState } from "../hooks/useStory";
import "./EvidenceTag.css";

/** Screenshots Samuel adds to src/assets/evidence/<id>.jpg show on the tag. */
const SHOTS = import.meta.glob<string>(
  "../assets/evidence/*.{jpg,jpeg,png,webp}",
  {
    eager: true,
    import: "default",
  },
);

function shotFor(id: string): string | null {
  for (const [path, url] of Object.entries(SHOTS)) {
    const file = path.split("/").pop() ?? "";
    if (file.replace(/\.[a-z]+$/, "") === id) return url;
  }
  return null;
}

/** A paper evidence tag on a string beside the phone, like a police locker tag. */
function EvidenceTag({ state }: { state: ExhibitState }) {
  const { exhibit } = state;
  const shot = shotFor(exhibit.id);
  return (
    <aside className="evidence" aria-label={`Evidence ${state.number}`}>
      <i className="evidence-hole" aria-hidden="true" />
      <header>
        EVIDENCE {String(state.number).padStart(2, "0")}/{state.total}
      </header>
      {shot && <img src={shot} alt={`Fact-check: ${exhibit.verdict}`} />}
      <dl>
        {exhibit.rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="evidence-you">YOU watched {state.watchedSec} s</p>
      <a href={exhibit.source.url} target="_blank" rel="noreferrer">
        SRC · {exhibit.source.name.toUpperCase()} · {exhibit.source.date}
      </a>
    </aside>
  );
}

export default EvidenceTag;
