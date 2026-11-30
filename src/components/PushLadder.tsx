import { LADDERS } from "../data/politics";
import type { ProfileState } from "../hooks/useStory";

/**
 * Bottom right of the phone: the push. All five steps from where you
 * started to where it is taking you, the same steps as the tapes on the
 * wall. The ones you have been shown are filled in; the one now is lit.
 */
function PushLadder({ profile }: { profile: ProfileState }) {
  const { push, fakes } = profile;
  if (push === null) return null;
  const ladder = LADDERS[push.side];
  const easy = profile.slots.find((s) => s.key === "persuadable");
  const steps = ladder.rungs.map((rung, i) => ({ rung, i })).reverse();
  return (
    <section className="scan-group scan-ladder" aria-label="The push">
      <span className="scan-group-tab is-red">WHERE IT IS TAKING YOU</span>
      <div className="scan-box scan-ladder-box">
        <div className="scan-ladder-side">
          <span className="scan-k">YOUR SIDE</span>
          <strong>{ladder.rungs[0].label}</strong>
        </div>
        <ol className="scan-rungs">
          {steps.map(({ rung, i }) => {
            const state =
              i === push.level ? "is-now" : i < push.level ? "is-done" : "";
            return (
              <li key={rung.label} className={`is-step-${i} ${state}`}>
                <b>{i + 1}</b>
                <span>{rung.title}</span>
                <small>{rung.mood}</small>
              </li>
            );
          })}
        </ol>
        {easy?.open && (
          <div className="scan-ladder-row">
            <span className="scan-k">EASY TO MOVE</span>
            <strong>{easy.value}</strong>
          </div>
        )}
        {fakes && (
          <div className="scan-ladder-row">
            <span className="scan-k">REAL FAKES SEEN</span>
            <strong>
              {fakes.seen}
              <small> OF {fakes.total}</small>
            </strong>
          </div>
        )}
      </div>
    </section>
  );
}

export default PushLadder;
