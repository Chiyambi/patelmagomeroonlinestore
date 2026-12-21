import React from 'react';

type VideoInfo =
  | { kind: 'embed'; platform: string; src: string; vertical: boolean }
  | { kind: 'link'; platform: string; href: string };

const PLATFORM_NAMES: Array<[RegExp, string]> = [
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, 'YouTube'],
  [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)facebook\.com$|(^|\.)fb\.watch$|(^|\.)fb\.com$/, 'Facebook'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)whatsapp\.com$/, 'WhatsApp'],
];

/** Works out how to show a video link. Only https links are used. */
export function parseVideoUrl(raw?: string | null): VideoInfo | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  const platform = PLATFORM_NAMES.find(([pattern]) => pattern.test(host))?.[1] || 'video';

  // YouTube: watch?v=, youtu.be/ID, /shorts/ID, /embed/ID, /live/ID
  if (platform === 'YouTube') {
    let id = '';
    if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
    else if (url.searchParams.get('v')) id = url.searchParams.get('v') || '';
    else {
      const match = url.pathname.match(/^\/(shorts|embed|live)\/([^/?#]+)/);
      if (match) id = match[2];
    }
    if (/^[\w-]{6,20}$/.test(id)) {
      return {
        kind: 'embed',
        platform,
        src: `https://www.youtube-nocookie.com/embed/${id}`,
        vertical: url.pathname.startsWith('/shorts/'),
      };
    }
  }

  // TikTok: /@user/video/1234567890
  if (platform === 'TikTok') {
    const match = url.pathname.match(/\/video\/(\d{8,25})/);
    if (match) return { kind: 'embed', platform, src: `https://www.tiktok.com/embed/v2/${match[1]}`, vertical: true };
  }

  // Facebook: videos, watch links and reels can use the official video plugin.
  if (platform === 'Facebook' && host !== 'fb.watch' && /\/(videos|watch|reel|share\/v|share\/r)\b/.test(url.pathname + url.search)) {
    const isReel = /\/(reel|share\/r)\b/.test(url.pathname);
    return {
      kind: 'embed',
      platform,
      src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url.toString())}&show_text=false`,
      vertical: isReel,
    };
  }

  return { kind: 'link', platform, href: url.toString() };
}

export const VideoEmbed: React.FC<{ url?: string | null; title: string; className?: string }> = ({ url, title, className = '' }) => {
  const info = parseVideoUrl(url);
  if (!info) return null;

  if (info.kind === 'link') {
    return (
      <a
        href={info.href}
        target="_blank"
        rel="noopener noreferrer"
        className={`flex items-center gap-3 rounded-xl border border-outline-variant bg-surface-container-low px-4 py-3 font-bold text-on-surface hover:border-primary hover:text-primary ${className}`}
      >
        <span className="material-symbols-outlined text-[28px] text-error" aria-hidden="true">play_circle</span>
        Watch the video{info.platform !== 'video' ? ` on ${info.platform}` : ''}
        <span className="material-symbols-outlined ml-auto text-[18px]" aria-hidden="true">open_in_new</span>
      </a>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden rounded-xl bg-black ${info.vertical ? 'aspect-[9/16] max-w-[340px] mx-auto' : 'aspect-video'} ${className}`}
    >
      <iframe
        src={info.src}
        title={title}
        loading="lazy"
        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="absolute inset-0 h-full w-full border-0"
      />
    </div>
  );
};
