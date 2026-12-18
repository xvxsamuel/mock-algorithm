import { Fragment } from "react";
import { censorParts } from "../algorithm/censor";
import "./Censored.css";

/** About one letter's width of bar per letter it covers. */
const CH_PER_LETTER = 0.9;

type CensoredProps = { text: string };

/** Text from the feed, with the app's brand name covered by a bar. */
function Censored({ text }: CensoredProps) {
  return (
    <>
      {censorParts(text).map((part, i) =>
        part.censored ? (
          <span
            key={i}
            className="censor-bar"
            role="img"
            aria-label="censored"
            style={{ width: `${part.length * CH_PER_LETTER}ch` }}
          />
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

export default Censored;
