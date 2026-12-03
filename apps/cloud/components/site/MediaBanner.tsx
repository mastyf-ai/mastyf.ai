import { BgVideo } from './BgVideo';

/** A rounded strip of real footage for pages that live inside a sidebar layout (docs, Attack Lab, Certified). */
export function MediaBanner({ media, label }: { media: string; label?: string }) {
  return (
    <div className="s-banner" aria-hidden={label ? undefined : true}>
      <BgVideo src={`/media/${media}.mp4`} poster={`/media/${media}.jpg`} />
      <div className="s-banner__shade" />
      {label && <span className="s-banner__label">{label}</span>}
    </div>
  );
}
