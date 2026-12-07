export function GuideVideo({ id, heading = "Watch how it works", compact = false }: {
  id: string;
  heading?: string;
  compact?: boolean;
}) {
  return (
    <figure className={compact ? "guide-video guide-video--compact" : "guide-video"} aria-labelledby={id}>
      <div className="guide-video-frame">
        <video
          controls
          playsInline
          preload="none"
          poster="/video/how-it-works-poster.jpg"
          width={1280}
          height={720}
          aria-label="27-second walkthrough showing how to create, share, and open a Festival With Friends countdown calendar"
        >
          <source src="/video/how-it-works.mp4" type="video/mp4" />
          <track kind="captions" src="/video/how-it-works.en.vtt" srcLang="en" label="English" default />
          Your browser does not support embedded video. Follow the written steps on this page instead.
        </video>
      </div>
      <figcaption id={id}>
        <strong>{heading}</strong> (27 sec) — Create a calendar, share a link or poster, collect wishes, and unlock them on their dates.
      </figcaption>
    </figure>
  );
}
