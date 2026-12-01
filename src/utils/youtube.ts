export interface PlaylistVideo {
  id: string;
  title: string;
  thumbnail: string;
}

export const getYouTubeVideoId = (url?: string): string | null => {
  if (!url) return null;

  try {
    const parsedUrl = new URL(url.trim());
    const hostname = parsedUrl.hostname.replace(/^www\./, "");
    let videoId: string | null = null;

    if (hostname === "youtu.be") {
      videoId = parsedUrl.pathname.split("/").filter(Boolean)[0] || null;
    } else if (
      hostname === "youtube.com" ||
      hostname === "m.youtube.com"
    ) {
      if (
        parsedUrl.pathname.startsWith("/embed/") ||
        parsedUrl.pathname.startsWith("/shorts/") ||
        parsedUrl.pathname.startsWith("/live/")
      ) {
        videoId = parsedUrl.pathname.split("/")[2] || null;
      } else {
        videoId = parsedUrl.searchParams.get("v");
      }
    }

    return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)
      ? videoId
      : null;
  } catch {
    return null;
  }
};

export const getYouTubePlaylistId = (url?: string): string | null => {
  if (!url) return null;

  const trimmed = url.trim();
  if (/^[A-Za-z0-9_-]{10,}$/.test(trimmed) && !trimmed.includes("http")) {
    return trimmed;
  }

  try {
    const parsedUrl = new URL(trimmed);
    const listId = parsedUrl.searchParams.get("list");
    return listId && /^[A-Za-z0-9_-]+$/.test(listId) ? listId : null;
  } catch {
    return null;
  }
};

const decodeXmlEntities = (value: string) =>
  value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

function extractJsonObject(source: string, startIndex: number): unknown | null {
  const braceStart = source.indexOf("{", startIndex);
  if (braceStart === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = braceStart; i < source.length; i++) {
    const char = source[i];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (char === "\\") {
      escaped = true;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (char === "{") depth++;
      else if (char === "}") {
        depth--;
        if (depth === 0) {
          const jsonSlice = source.slice(braceStart, i + 1);
          try {
            return JSON.parse(jsonSlice);
          } catch {
            return null;
          }
        }
      }
    }
  }

  return null;
}

function extractStringTitle(value: unknown): string {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  if (value && typeof value === "object") {
    const obj = value as {
      simpleText?: string;
      runs?: Array<{ text?: string }>;
    };
    if (typeof obj.simpleText === "string" && obj.simpleText.trim()) {
      return obj.simpleText.trim();
    }
    if (Array.isArray(obj.runs)) {
      const joined = obj.runs
        .map((r) => r?.text ?? "")
        .join("")
        .trim();
      if (joined) return joined;
    }
  }
  return "";
}

function getTitleFromNode(node: Record<string, unknown>): string {
  const candidates = [node.title, node.headline, node.accessibility];
  for (const cand of candidates) {
    const found = extractStringTitle(cand);
    if (found) return found;
  }

  const label = (
    node.accessibility as { accessibilityData?: { label?: string } } | undefined
  )?.accessibilityData?.label;
  if (typeof label === "string" && label.trim()) {
    return label.trim().split(" por ")[0].split(" by ")[0].trim();
  }

  return "Vídeo";
}

function collectPlaylistVideosFromData(
  root: unknown,
  seen: Set<string>,
  out: PlaylistVideo[]
): void {
  if (!root || typeof root !== "object") return;

  if (Array.isArray(root)) {
    for (const item of root) {
      collectPlaylistVideosFromData(item, seen, out);
    }
    return;
  }

  const record = root as Record<string, unknown>;

  if (
    typeof record.videoId === "string" &&
    /^[A-Za-z0-9_-]{11}$/.test(record.videoId)
  ) {
    const id = record.videoId;
    const title = getTitleFromNode(record);

    if (
      !seen.has(id) &&
      title !== "Private video" &&
      title !== "Deleted video"
    ) {
      seen.add(id);
      out.push({
        id,
        title,
        thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      });
    }
  }

  for (const value of Object.values(record)) {
    collectPlaylistVideosFromData(value, seen, out);
  }
}

async function fetchYouTubePlaylistFromPage(
  playlistId: string
): Promise<PlaylistVideo[]> {
  try {
    const playlistPageUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(
      playlistId
    )}`;
    const response = await fetch(playlistPageUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        Cookie: "CONSENT=YES+cb.20210328-17-p0.en+FX+100",
      },
      next: { revalidate: 3600 },
    });

    if (!response.ok) return [];

    const html = await response.text();
    const markerIndex = html.indexOf("ytInitialData");
    if (markerIndex === -1) return [];

    const initialData = extractJsonObject(html, markerIndex);
    if (!initialData) return [];

    const seen = new Set<string>();
    const videos: PlaylistVideo[] = [];
    collectPlaylistVideosFromData(initialData, seen, videos);
    return videos;
  } catch {
    return [];
  }
}

async function fetchYouTubePlaylistFromRss(
  playlistId: string
): Promise<PlaylistVideo[]> {
  try {
    const feedUrl = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(
      playlistId
    )}`;
    const response = await fetch(feedUrl, {
      headers: { "User-Agent": "Mozilla/5.0" },
      next: { revalidate: 3600 },
    });

    if (!response.ok) return [];

    const xml = await response.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) ?? [];

    return entries
      .map((entry) => {
        const idMatch = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i);
        const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/i);
        const thumbMatch = entry.match(
          /<media:thumbnail[^>]+url=["']([^"']+)["']/i
        );

        const id = idMatch?.[1]?.trim() ?? "";
        const title = decodeXmlEntities(titleMatch?.[1]?.trim() ?? "Vídeo");
        const thumbnail =
          thumbMatch?.[1]?.trim() ||
          (id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : "");

        return { id, title, thumbnail };
      })
      .filter((video) => /^[A-Za-z0-9_-]{11}$/.test(video.id));
  } catch {
    return [];
  }
}

export async function fetchYouTubePlaylistVideos(
  playlistUrl?: string
): Promise<PlaylistVideo[]> {
  const playlistId = getYouTubePlaylistId(playlistUrl);
  if (!playlistId) return [];

  const apiKey = process.env.YOUTUBE_API_KEY;

  if (apiKey) {
    const videos: PlaylistVideo[] = [];
    let pageToken: string | undefined;

    do {
      const endpoint = new URL(
        "https://www.googleapis.com/youtube/v3/playlistItems"
      );
      endpoint.searchParams.set("part", "snippet");
      endpoint.searchParams.set("maxResults", "50");
      endpoint.searchParams.set("playlistId", playlistId);
      endpoint.searchParams.set("key", apiKey);
      if (pageToken) endpoint.searchParams.set("pageToken", pageToken);

      const response = await fetch(endpoint.toString(), {
        next: { revalidate: 3600 },
      });
      if (!response.ok) break;

      const data = await response.json();
      for (const item of data.items ?? []) {
        const id = item?.snippet?.resourceId?.videoId;
        const title = item?.snippet?.title ?? "Vídeo";
        const thumbnail =
          item?.snippet?.thumbnails?.medium?.url ||
          item?.snippet?.thumbnails?.high?.url ||
          (id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : "");

        if (
          id &&
          /^[A-Za-z0-9_-]{11}$/.test(id) &&
          title !== "Private video" &&
          title !== "Deleted video"
        ) {
          videos.push({ id, title, thumbnail });
        }
      }

      pageToken = data.nextPageToken;
    } while (pageToken);

    if (videos.length > 0) return videos;
  }

  const pageVideos = await fetchYouTubePlaylistFromPage(playlistId);
  if (pageVideos.length > 0) return pageVideos;

  return fetchYouTubePlaylistFromRss(playlistId);
}