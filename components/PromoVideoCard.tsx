'use client';

import React, { useState } from 'react';
import { Play, Maximize2, Film } from 'lucide-react';
import { getPromoVideoInfo } from '@/lib/appUtils';

interface PromoVideoCardProps {
  promoVideoUrl?: string;
  appName: string;
  bannerUrl?: string;
  onOpenCinemaModal: () => void;
}

export function PromoVideoCard({
  promoVideoUrl,
  appName,
  bannerUrl,
  onOpenCinemaModal,
}: PromoVideoCardProps) {
  const [isPlayingInline, setIsPlayingInline] = useState(false);
  const videoInfo = getPromoVideoInfo(promoVideoUrl);

  if (videoInfo.type === 'none') {
    return null;
  }

  return (
    <div className="flex flex-col items-center shrink-0 snap-center group">
      <div
        className="relative shrink-0 h-[340px] xs:h-[370px] sm:h-[400px] md:h-[430px] w-[270px] xs:w-[330px] sm:w-[460px] md:w-[560px] rounded-2xl sm:rounded-3xl overflow-hidden border border-zinc-800/90 hover:border-purple-500/80 bg-zinc-950 shadow-xl hover:shadow-2xl hover:shadow-purple-950/50 transition-all duration-300 flex items-center justify-center"
      >
        {/* Subtle Outer Bezel Rim */}
        <div className="absolute inset-0 pointer-events-none rounded-2xl sm:rounded-3xl ring-1 ring-inset ring-white/10 z-20" />

        {/* Top-left Play Store style Trailer badge */}
        <div className="absolute top-3 left-3 z-30 pointer-events-none flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-950/80 backdrop-blur-md border border-white/15 text-[11px] font-bold text-white shadow-md">
          <Film className="w-3 h-3 text-purple-400" />
          <span>Promo Video</span>
        </div>

        {/* Top-right Expand to Cinema Modal button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsPlayingInline(false);
            onOpenCinemaModal();
          }}
          aria-label={`Open ${appName} promotional video in cinema modal`}
          title="Open in cinema view"
          className="absolute top-3 right-3 z-30 p-2 rounded-full bg-zinc-950/85 hover:bg-purple-600 backdrop-blur-md border border-white/20 text-white shadow-md transition-colors cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        {isPlayingInline ? (
          videoInfo.type === 'youtube' ? (
            <iframe
              src={videoInfo.embedUrl}
              title={`${appName} Promotional Video`}
              className="w-full h-full border-0 bg-black"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          ) : (
            <video
              src={videoInfo.src}
              poster={bannerUrl || undefined}
              controls
              autoPlay
              playsInline
              className="w-full h-full object-contain bg-black"
            />
          )
        ) : (
          <button
            type="button"
            onClick={() => setIsPlayingInline(true)}
            aria-label={`Play ${appName} promotional video`}
            className="relative w-full h-full flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 group/play"
          >
            {/* Poster / First-Frame Backdrop */}
            {videoInfo.type === 'youtube' && (videoInfo.thumbnailUrl || bannerUrl) ? (
              <img
                src={videoInfo.thumbnailUrl || bannerUrl}
                alt={`${appName} promotional video thumbnail`}
                className="w-full h-full object-cover group-hover/play:scale-[1.02] transition-transform duration-500"
              />
            ) : videoInfo.type === 'direct' ? (
              <video
                src={`${videoInfo.src}#t=0.5`}
                poster={bannerUrl || undefined}
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-cover group-hover/play:scale-[1.02] transition-transform duration-500 pointer-events-none"
              />
            ) : (
              bannerUrl && (
                <img
                  src={bannerUrl}
                  alt={`${appName} promotional video`}
                  className="w-full h-full object-cover"
                />
              )
            )}

            {/* Ambient Scrim */}
            <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/85 via-zinc-950/30 to-zinc-950/20 group-hover/play:bg-zinc-950/40 transition-colors" />

            {/* Play Store-Style Centered Play Button */}
            <div className="relative z-10 flex flex-col items-center gap-3">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/95 text-zinc-950 flex items-center justify-center shadow-2xl shadow-black/60 group-hover/play:scale-110 group-hover/play:bg-purple-500 group-hover/play:text-white transition-all duration-300">
                <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current ml-1" />
              </div>
              <span className="px-3 py-1 rounded-full bg-zinc-950/75 backdrop-blur-md border border-white/15 text-xs font-semibold text-zinc-100">
                Watch App Trailer
              </span>
            </div>
          </button>
        )}
      </div>
    </div>
  );
}
