import { BgVideo } from './BgVideo';

/**
 * Subdued, relevant footage behind an ordinary content section (put `s-amb` on the section). The clip is
 * lazy-loaded and only plays while on screen; a dark wash keeps text legible and the top/bottom edges fade
 * into the page so consecutive sections flow together.
 */
export function Ambient({ media, strength = 'normal' }: { media: string; strength?: 'soft' | 'normal' | 'strong' }) {
  return (
    <div className={`s-amb__bg s-amb__bg--${strength}`} aria-hidden="true">
      <BgVideo src={`/media/${media}.mp4`} poster={`/media/${media}.jpg`} className="s-amb__video" />
      <div className="s-amb__shade" />
    </div>
  );
}
