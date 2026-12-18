import { useId, useState } from "react";
import { DEFAULT_BRIGHTNESS, displayGamma } from "../scene/brightness";
import "./BrightnessCalibration.css";

type Props = {
  progress: number;
  onConfirm: (value: number) => void;
};

export default function BrightnessCalibration({ progress, onConfirm }: Props) {
  const [value, setValue] = useState(DEFAULT_BRIGHTNESS);
  const hint = useId();
  const gamma = displayGamma(value);

  return (
    <form
      className="calibration"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm(value);
      }}
    >
      <h2>BRIGHTNESS</h2>
      <img
        className="loading-eye"
        src={`${import.meta.env.BASE_URL}eye.svg`}
        alt=""
        style={{ opacity: 0.065 ** gamma }}
      />
      <div className="calibration-scale">
        <button
          type="button"
          aria-label="Darker"
          disabled={value === 0}
          onClick={() => setValue(value - 5)}
        />
        <div className="calibration-steps">
          {Array.from({ length: 14 }, (_, i) => {
            const grey = Math.round(255 * ((i + 1) / 14) ** gamma);
            return (
              <span
                key={i}
                style={{ backgroundColor: `rgb(${grey} ${grey} ${grey})` }}
              />
            );
          })}
          <input
            autoFocus
            aria-label="Brightness"
            aria-describedby={hint}
            type="range"
            min={0}
            max={100}
            step={5}
            value={value}
            onChange={(event) => setValue(event.currentTarget.valueAsNumber)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                onConfirm(value);
              }
            }}
          />
        </div>
        <button
          type="button"
          aria-label="Brighter"
          disabled={value === 100}
          onClick={() => setValue(value + 5)}
        />
      </div>
      <p id={hint}>
        Adjust until you can just see the eye and tell each shade apart.
      </p>
      <button className="calibration-confirm" type="submit">
        CONTINUE
      </button>
      <small>{progress < 100 ? `Loading ${progress}%` : "Ready"}</small>
    </form>
  );
}
