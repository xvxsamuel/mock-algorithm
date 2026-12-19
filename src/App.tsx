import { useState } from "react";
import AlgorithmPanel from "./components/AlgorithmPanel";
import ChainCard from "./components/ChainCard";
import LinkLayer from "./components/LinkLayer";
import PauseCover from "./components/PauseCover";
import PhoneFeed from "./components/PhoneFeed";
import PlanBreak from "./components/PlanBreak";
import RoomScene from "./components/RoomScene";
import SessionEnd from "./components/SessionEnd";
import SheetHandle from "./components/SheetHandle";
import { useFeed } from "./hooks/useFeed";
import { useHash } from "./hooks/useHash";
import { notesOf, useLinks } from "./hooks/useLinks";
import { PopupContext, usePopupSurface, type Popup } from "./hooks/usePopup";
import { useMedia } from "./hooks/useMedia";
import { useReveal } from "./hooks/useReveal";
import { useSession } from "./hooks/useSession";

function App() {
  // The feed from your own eyes, in a 3D room. The flat view it grew out of
  // is still at #split.
  const split = useHash() === "#split";
  return <View key={String(split)} split={split} />;
}

function View({ split }: { split: boolean }) {
  const popup = useState<Popup>(null);
  return (
    <PopupContext value={popup}>
      {split ? <SplitView /> : <RoomScene />}
    </PopupContext>
  );
}

/** The phone on the left, what the algorithm sees on the right. */
function SplitView() {
  const feed = useFeed();
  // Lines from the phone to whatever part of the panel just changed.
  const { links, feedArea, trackPress, liveOf, removeLink } = useLinks(feed);
  const session = useSession(feed);
  const narrow = useMedia("(max-width: 900px)");
  const panel = usePopupSurface<HTMLElement>({
    active: session.sheetOpen,
    onDismiss: session.toggleSheet,
  });
  const reveal = useReveal(feed);
  const { current } = feed;

  return (
    <main className="app">
      <section
        className="app-feed"
        aria-label="Video feed"
        inert={feed.ended || session.sheetOpen}
        ref={feedArea}
        onPointerDownCapture={trackPress}
      >
        <PhoneFeed feed={feed} showAdDetails>
          {session.planBreak && (
            <PlanBreak
              feed={feed}
              onKeep={session.keepBreak}
              onLeave={() => session.leave(null)}
            />
          )}
          {session.cause !== null && (
            <ChainCard
              cause={session.cause}
              video={current.video}
              onKeep={session.keepWhy}
            />
          )}
          {session.paused && <PauseCover onResume={session.togglePause} />}
        </PhoneFeed>
      </section>
      <section
        {...panel}
        className={session.sheetOpen ? "app-panel is-open" : "app-panel"}
        aria-label="What the algorithm sees"
        inert={feed.ended || session.phoneOpen}
      >
        <SheetHandle
          feed={feed}
          open={session.sheetOpen}
          onToggle={session.toggleSheet}
        />
        <AlgorithmPanel
          hidden={narrow && !session.sheetOpen}
          feed={feed}
          notes={notesOf(links)}
          reveal={reveal}
          paused={session.paused}
          onPause={session.togglePause}
          onLeave={session.leave}
        />
      </section>
      <LinkLayer links={links} onDone={removeLink} liveOf={liveOf} />
      {feed.ended && (
        <SessionEnd
          feed={feed}
          onBack={feed.resume}
          returnTo={session.leftFrom}
          onRestart={() => window.location.reload()}
        />
      )}
    </main>
  );
}

export default App;
