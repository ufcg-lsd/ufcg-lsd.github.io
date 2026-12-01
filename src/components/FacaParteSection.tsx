"use client";

import { useState } from "react";
import { documentToReactComponents } from "@contentful/rich-text-react-renderer";
import { Document } from "@contentful/rich-text-types";
import { IFacaParte, IResearchLine } from "@/utils/interfaces";
import { Mail } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ResearchLines } from "./ResearchLines";
import {
  getYouTubePlaylistId,
  getYouTubeVideoId,
  PlaylistVideo,
} from "@/utils/youtube";

export const FacaParteSection = ({
  title,
  text,
  facaParte,
  videos = [],
  email,
  researchLines = [],
}: {
  title?: string;
  text?: { json: Document };
  facaParte?: IFacaParte;
  videos?: PlaylistVideo[];
  email?: string;
  researchLines?: IResearchLine[];
}) => {
  const playlistId = getYouTubePlaylistId(facaParte?.playlistUrl);
  const fallbackVideoId = getYouTubeVideoId(facaParte?.playlistUrl);
  const [selectedId, setSelectedId] = useState<string | null>(
    videos[0]?.id ?? fallbackVideoId ?? null
  );

  const activeVideoId = selectedId ?? videos[0]?.id ?? fallbackVideoId ?? null;
  const hasPlaylistOrVideo =
    videos.length > 0 || Boolean(playlistId) || Boolean(activeVideoId);

  const iframeSrc = activeVideoId
    ? playlistId
      ? `https://www.youtube-nocookie.com/embed/${activeVideoId}?list=${playlistId}`
      : `https://www.youtube-nocookie.com/embed/${activeVideoId}`
    : playlistId
      ? `https://www.youtube-nocookie.com/embed/videoseries?list=${playlistId}`
      : null;

  return (
    <div className="flex flex-col gap-6 py-4">
      <div className="flex flex-col md:flex-row gap-8 items-start">
        {hasPlaylistOrVideo && iframeSrc ? (
          <div className="w-full md:w-1/2 shrink-0 flex flex-col gap-3">
            <div className="aspect-video w-full overflow-hidden rounded-xs bg-gray-100">
              <iframe
                src={iframeSrc}
                title="Playlist do laboratório LSD"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
                loading="lazy"
                className="h-full w-full border-0"
              />
            </div>

            {videos.length > 1 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {videos.map((video) => {
                  const isSelected = video.id === activeVideoId;
                  return (
                    <button
                      key={video.id}
                      type="button"
                      onClick={() => setSelectedId(video.id)}
                      title={video.title}
                      className={`aspect-video w-full overflow-hidden rounded-xs border-2 transition ${
                        isSelected
                          ? "border-amber-500 ring-2 ring-amber-400/40"
                          : "border-transparent opacity-75 hover:opacity-100"
                      }`}
                    >
                      <img
                        src={video.thumbnail}
                        alt={video.title}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : facaParte?.thumb ? (
          <div className="w-full md:w-1/2 shrink-0 overflow-hidden rounded-xs">
            <Image
              src={facaParte.thumb.url}
              width={facaParte.thumb.width}
              height={facaParte.thumb.height}
              alt="Faça parte"
              className="w-full h-auto object-cover rounded-xs max-h-80"
            />
          </div>
        ) : (
          <div className="w-full md:w-1/2 shrink-0 flex items-center justify-center rounded-xs bg-gray-50 min-h-80">
          </div>
        )}

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h2 className="text-xl md:text-2xl font-bold text-gray-900">
              {title}
            </h2>
            {text && (
              <div className="text-gray-700 leading-relaxed text-justify">
                {documentToReactComponents(text.json)}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            {email && (
              <a
                href={`mailto:${email}`}
                className="inline-flex items-center gap-2 rounded-xs bg-amber-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-600"
              >
                <Mail size={16} strokeWidth={2} />
                Falar com o laboratório
              </a>
            )}
            <Link
              href="/projetos"
              className="inline-flex items-center gap-2 rounded-xs border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-900 transition-colors hover:bg-gray-50"
            >
              Ver projetos abertos
            </Link>
          </div>

          <ResearchLines lines={researchLines} />
        </div>
      </div>
    </div>
  );
};