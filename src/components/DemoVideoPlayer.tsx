import React from 'react';
import { parseDemoVideoEmbed } from '../utils/siteSettings';

interface DemoVideoPlayerProps {
  url?: string;
  title?: string;
  autoPlay?: boolean;
  className?: string;
}

export const DemoVideoPlayer: React.FC<DemoVideoPlayerProps> = ({
  url,
  title = 'SnapOrder Demo Video',
  autoPlay = false,
  className = '',
}) => {
  const parsed = parseDemoVideoEmbed(url);
  if (parsed.kind === 'none') return null;

  return (
    <div
      className={`relative w-full aspect-video rounded-xl overflow-hidden bg-[#0F172A] border border-[#E5E7EB] ${className}`}
    >
      {parsed.kind === 'video' ? (
        <video
          key={parsed.src}
          src={parsed.src}
          controls
          playsInline
          autoPlay={autoPlay}
          preload="metadata"
          className="w-full h-full object-contain bg-black"
        >
          Your browser does not support HTML5 video playback.
        </video>
      ) : (
        <iframe
          key={parsed.embedUrl}
          src={autoPlay && parsed.kind === 'youtube' ? `${parsed.embedUrl}&autoplay=1` : parsed.embedUrl}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          className="w-full h-full border-0"
        />
      )}
    </div>
  );
};
