import type { RoomTag } from "../hooks/useStory";
import "./RoomTags.css";

/** Paper tags and chips that drop into the room for a moment. */
function RoomTags({ tags }: { tags: readonly RoomTag[] }) {
  return (
    <div className="room-tags" aria-live="polite">
      {tags.map((tag) => (
        <span key={tag.key} className={`room-tag is-${tag.tone} at-${tag.key}`}>
          {tag.tone === "paper" && <i aria-hidden="true" />}
          {tag.text}
        </span>
      ))}
    </div>
  );
}

export default RoomTags;
