import { useEffect, useRef, useState } from "react";
import { X, Image as ImageIcon, Video, Upload } from "lucide-react";
import { EmojiPicker } from "@/components/EmojiPicker";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { extractHashtags } from "@/lib/hashtags";
import { resolveMentions, insertMentionNotifications } from "@/lib/mentions";
import { toast } from "sonner";

export function PostComposer({
  open,
  onClose,
  onPosted,
}: {
  open: boolean;
  onClose: () => void;
  onPosted?: () => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<
    Array<{
      file: File;
      preview: string;
      kind: "image" | "video" | "gif";
      durationMs: number | null;
    }>
  >([]);
  const [posting, setPosting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => files.forEach((item) => URL.revokeObjectURL(item.preview)), []);

  async function addFiles(incoming: File[]) {
    const available = Math.max(0, 10 - files.length);
    if (incoming.length > available) toast.error("Máximo de 10 ficheiros por publicação.");
    const picked = incoming
      .slice(0, available)
      .filter((file) => file.type.startsWith("image/") || file.type.startsWith("video/"));
    const additions: typeof files = [];
    for (const file of picked) {
      const isVideo = file.type.startsWith("video/");
      if (isVideo && file.size > 40 * 1024 * 1024) {
        toast.error(`${file.name}: máximo de 40 MB.`);
        continue;
      }
      if (!isVideo && file.size > 15 * 1024 * 1024) {
        toast.error(`${file.name}: máximo de 15 MB.`);
        continue;
      }
      const preview = URL.createObjectURL(file);
      let durationMs: number | null = null;
      if (isVideo) {
        durationMs = await new Promise<number | null>((resolve) => {
          const video = document.createElement("video");
          video.preload = "metadata";
          video.onloadedmetadata = () =>
            resolve(Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : null);
          video.onerror = () => resolve(null);
          video.src = preview;
        });
        if (durationMs != null && durationMs > 60_000) {
          URL.revokeObjectURL(preview);
          toast.error(`${file.name}: máximo de 60 segundos.`);
          continue;
        }
      }
      additions.push({
        file,
        preview,
        kind: isVideo ? "video" : file.type === "image/gif" ? "gif" : "image",
        durationMs,
      });
    }
    setFiles((current) => [...current, ...additions]);
  }

  function removeFile(index: number) {
    setFiles((current) => {
      const item = current[index];
      if (item) URL.revokeObjectURL(item.preview);
      return current.filter((_, i) => i !== index);
    });
  }

  function clearFiles() {
    files.forEach((item) => URL.revokeObjectURL(item.preview));
    setFiles([]);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function submit() {
    const content = text.trim();
    if (!content && files.length === 0) return;
    setPosting(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authed");

      const { content: resolved, userIds: mentioned } = await resolveMentions(content);
      const hashtags = extractHashtags(resolved);
      const { data: inserted, error } = await supabase
        .from("posts")
        .insert({ user_id: user.id, content: resolved, image_path: null, hashtags })
        .select("id")
        .single();
      if (error) throw error;
      const mediaRows = [];
      for (let position = 0; position < files.length; position += 1) {
        const item = files[position];
        if (!item) continue;
        const safeExt = (
          item.file.name.split(".").pop() || (item.kind === "video" ? "mp4" : "jpg")
        ).replace(/[^a-zA-Z0-9]/g, "");
        const key = `${user.id}/posts/${inserted.id}/${position}-${crypto.randomUUID()}.${safeExt}`;
        const upload = await supabase.storage
          .from("post-media")
          .upload(key, item.file, { contentType: item.file.type });
        if (upload.error) throw upload.error;
        mediaRows.push({
          post_id: inserted.id,
          position,
          path: `post-media/${key}`,
          kind: item.kind,
          duration_ms: item.durationMs,
        });
      }
      if (mediaRows.length) {
        const { error: mediaError } = await supabase.from("post_media").insert(mediaRows);
        if (mediaError) throw mediaError;
        const firstImage = mediaRows.find((row) => row.kind !== "video");
        if (firstImage)
          await supabase
            .from("posts")
            .update({ image_path: firstImage.path })
            .eq("id", inserted.id);
      }
      if (inserted && mentioned.length) {
        await insertMentionNotifications(user.id, inserted.id, mentioned);
      }

      setText("");
      clearFiles();
      onPosted?.();
      onClose();
    } catch (e: any) {
      toast.error(e.message ?? t("error.generic"));
    } finally {
      setPosting(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-card border border-border rounded-t-2xl sm:rounded-2xl p-4"
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void addFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold">{t("feed.newPost")}</h2>
          <button onClick={onClose} className="p-2 -mr-2 rounded-full hover:bg-secondary">
            <X className="h-5 w-5" />
          </button>
        </div>
        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const pasted = Array.from(e.clipboardData.files).filter(
              (file) => file.type.startsWith("image/") || file.type.startsWith("video/"),
            );
            if (pasted.length) {
              e.preventDefault();
              void addFiles(pasted);
            }
          }}
          placeholder={t("feed.placeholder")}
          maxLength={500}
          rows={4}
          className="w-full bg-transparent text-foreground placeholder:text-muted-foreground resize-none focus:outline-none"
        />
        {files.length > 0 && (
          <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {files.map((item, index) => (
              <div
                key={`${item.file.name}-${item.file.lastModified}-${index}`}
                className="relative aspect-square overflow-hidden rounded-lg bg-secondary"
              >
                {item.kind === "video" ? (
                  <video
                    src={item.preview}
                    className="h-full w-full object-cover"
                    muted
                    playsInline
                  />
                ) : (
                  <img src={item.preview} alt="" className="h-full w-full object-cover" />
                )}
                <button
                  onClick={() => removeFile(index)}
                  className="absolute right-1 top-1 rounded-full bg-background/80 p-1.5"
                  aria-label={t("feed.removeImage")}
                >
                  <X className="h-4 w-4" />
                </button>
                <span className="absolute bottom-1 left-1 rounded bg-background/80 px-1.5 py-0.5 text-xs">
                  {index + 1}
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
          <Upload className="h-3.5 w-3.5" /> Arrasta, cola ou escolhe até 10 ficheiros ·{" "}
          {files.length}/10
        </div>
        <div className="flex items-center justify-between mt-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="p-2 rounded-full hover:bg-secondary text-primary"
              aria-label={t("feed.addImage")}
            >
              <ImageIcon className="h-5 w-5" />
              <Video className="h-4 w-4" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,video/*"
              multiple
              className="hidden"
              onChange={(e) => void addFiles(Array.from(e.target.files ?? []))}
            />
            <EmojiPicker onPick={(e) => setText((t) => t + e)} />
            <span className="text-xs text-muted-foreground">{text.length}/500</span>
          </div>
          <button
            onClick={submit}
            disabled={posting || (!text.trim() && files.length === 0)}
            className="rounded-full bg-primary text-[#1a1a1a] text-sm font-medium px-5 py-2 disabled:opacity-40"
          >
            {t("feed.post")}
          </button>
        </div>
      </div>
    </div>
  );
}
