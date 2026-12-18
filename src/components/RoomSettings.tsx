import { useId } from "react";
import { DEMO } from "../algorithm/story";

export type RoomSettingsProps = {
  brightness: number;
  onBrightness: (brightness: number) => void;
  volume: number;
  onVolume: (volume: number) => void;
  /** Whether the shorter demo run is selected. */
  demo: boolean;
  onDemo: (demo: boolean) => void;

  onBack: () => void;
  inGame?: boolean;
};

export default function RoomSettings({
  brightness,
  onBrightness,
  volume,
  onVolume,
  demo,
  onDemo,
  onBack,
  inGame,
}: RoomSettingsProps) {
  const brightnessId = useId();
  const volumeId = useId();
  return (
    <div className="room-menu-settings">
      <div className="room-menu-row">
        <label htmlFor={volumeId}>VOLUME</label>
        <output htmlFor={volumeId}>{Math.round(volume * 100)}%</output>
        <input
          id={volumeId}
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(volume * 100)}
          onChange={(event) =>
            onVolume(Number(event.currentTarget.value) / 100)
          }
          style={{ ["--fill" as string]: `${volume * 100}%` }}
        />
      </div>
      <div className="room-menu-row">
        <label htmlFor={brightnessId}>BRIGHTNESS</label>
        <output htmlFor={brightnessId}>{brightness}%</output>
        <input
          id={brightnessId}
          type="range"
          min={0}
          max={100}
          step={5}
          value={brightness}
          onChange={(event) => onBrightness(event.currentTarget.valueAsNumber)}
          style={{ ["--fill" as string]: `${brightness}%` }}
        />
      </div>
      <div className="room-menu-row">
        <span id={`${volumeId}-demo`}>
          DEMO MODE <small>{DEMO.targetMs / 60_000} MIN</small>
        </span>
        <button
          type="button"
          role="switch"
          className="room-menu-switch"
          aria-checked={demo}
          aria-labelledby={`${volumeId}-demo`}
          aria-describedby={inGame ? `${volumeId}-demo-note` : undefined}
          onClick={() => {
            onDemo(!demo);
          }}
        >
          {demo ? "ON" : "OFF"}
        </button>
        {inGame && (
          <small className="room-menu-note" id={`${volumeId}-demo-note`}>
            Switching starts over from the title.
          </small>
        )}
      </div>
      <button type="button" className="room-menu-back" onClick={onBack}>
        BACK
      </button>
    </div>
  );
}
