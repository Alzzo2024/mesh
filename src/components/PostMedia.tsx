import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Images } from "lucide-react";
import { resolveSignedUrl } from "@/components/SignedImage";
import { ImageLightbox } from "@/components/ImageLightbox";

export type PostMediaItem = {
  id?: string;
  path: string;
  kind: "image" | "video" | "gif";
  position: number;
  width?: number | null;
  height?: number | null;
  duration_ms?: number | null;
};

function VideoItem({ src, className }: { src: string; className: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void video.play().catch(() => undefined);
        else video.pause();
      },
      { threshold: 0.65 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      src={src}
      className={className}
      controls
      muted
      playsInline
      preload="metadata"
    />
  );
}

export function PostMedia({ media }: { media: PostMediaItem[] }) {
  const sorted = [...media].sort((a, b) => a.position - b.position);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [page, setPage] = useState(0);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const startX = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all(
      sorted.map(async (item) => [item.path, await resolveSignedUrl(item.path)] as const),
    ).then((pairs) => {
      if (!alive) return;
      setUrls(
        Object.fromEntries(pairs.filter((pair): pair is [string, string] => Boolean(pair[1]))),
      );
    });
    return () => {
      alive = false;
    };
  }, [media]);

  if (sorted.length === 0) return null;
  const pages = sorted.length > 4 ? sorted.map((item) => [item]) : [sorted];
  const visible = pages[Math.min(page, pages.length - 1)] ?? [];

  function move(delta: number) {
    setPage((current) => Math.max(0, Math.min(pages.length - 1, current + delta)));
  }

  return (
    <div
      className="relative mt-3 overflow-hidden rounded-lg border border-border bg-secondary"
      onTouchStart={(event) => {
        startX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const start = startX.current;
        const end = event.changedTouches[0]?.clientX;
        if (start == null || end == null) return;
        if (start - end > 45) move(1);
        if (end - start > 45) move(-1);
        startX.current = null;
      }}
    >
      <div className={`grid gap-0.5 ${visible.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
        {visible.map((item, index) => {
          const src = urls[item.path];
          if (!src) return <div key={item.path} className="aspect-video animate-pulse bg-muted" />;
          const tall = visible.length === 3 && index === 0;
          const className = `w-full object-cover ${visible.length === 1 ? "max-h-[32rem] min-h-48" : "h-48"} ${tall ? "row-span-2 h-full" : ""}`;
          return item.kind === "video" ? (
            <VideoItem key={item.path} src={src} className={className} />
          ) : (
            <button
              key={item.path}
              type="button"
              onClick={() => setLightbox(src)}
              className={tall ? "row-span-2" : ""}
            >
              <img
                src={src}
                alt=""
                loading="lazy"
                decoding="async"
                className={`${className} cursor-zoom-in`}
              />
            </button>
          );
        })}
      </div>
      {sorted.length > 1 && (
        <span
          className="pointer-events-none absolute right-2 top-2 rounded bg-background/80 p-1.5 text-foreground"
          aria-label={`${sorted.length} media`}
        >
          <Images className="h-4 w-4" />
        </span>
      )}
      {pages.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => move(-1)}
            disabled={page === 0}
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-background/80 p-2 disabled:opacity-30"
            aria-label="Anterior"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => move(1)}
            disabled={page === pages.length - 1}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-background/80 p-2 disabled:opacity-30"
            aria-label="Seguinte"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-background/80 px-2 py-1 text-xs">
            {page + 1}/{pages.length}
          </span>
        </>
      )}
      {lightbox && <ImageLightbox src={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}
