import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { COVER_COUNT, mediaSrc } from "../../shared/media.mjs";
import type { Format, MediaState, MediaStatus } from "../../shared/types";

/** 停止・再開でこれ以上ずれていたら、サーバーの位置に合わせる（秒） */
const DRIFT_SECONDS = 1;

interface MediaPanelProps {
  format: Format;
  media: MediaState;
  muted: boolean;
  clipRef: React.RefObject<HTMLVideoElement | null>;
  onStatus: (status: MediaStatus, duration?: number) => void;
}

/** 大画面に出す隠し絵・画像・映像・音楽。問題が変わるたびに作り直す */
export function MediaPanel({ format, media, muted, clipRef, onStatus }: MediaPanelProps) {
  const [failed, setFailed] = useState(false);
  const fail = () => {
    setFailed(true);
    onStatus("error");
  };

  return (
    <div className="media">
      {format === "video" || format === "music" ? (
        <Clip format={format} media={media} muted={muted} clipRef={clipRef} onStatus={onStatus} onFail={fail} />
      ) : format === "hidden" ? (
        <HiddenPicture media={media} onLoad={() => onStatus("ready")} onFail={fail} />
      ) : (
        <Picture media={media} onLoad={() => onStatus("ready")} onFail={fail} />
      )}
      {failed && <div className="media-error">素材を読み込めませんでした</div>}
    </div>
  );
}

interface PictureProps {
  media: MediaState;
  onLoad: (image: HTMLImageElement) => void;
  onFail: () => void;
}

function HiddenPicture({ media, onLoad, onFail }: PictureProps) {
  const [ratio, setRatio] = useState(16 / 9);

  return (
    <div className="hidden-picture">
      <div className="hidden-frame" style={{ "--ratio": ratio } as React.CSSProperties}>
        <Picture
          media={media}
          onLoad={(image) => {
            setRatio(image.naturalWidth / image.naturalHeight || 1);
            onLoad(image);
          }}
          onFail={onFail}
        />
        <div className="covers">
          {Array.from({ length: COVER_COUNT }, (_, i) => (
            <div key={i} className={`cover ${media.opened.includes(i) ? "is-open" : ""}`} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Picture({ media, onLoad, onFail }: PictureProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 任意のURLを、サーバーを通さずに読み込むため
    <img src={mediaSrc(media.ref)} alt="" referrerPolicy="no-referrer" onLoad={(e) => onLoad(e.currentTarget)} onError={onFail} />
  );
}

interface ClipProps extends MediaPanelProps {
  onFail: () => void;
}

function Clip({ format, media, muted, clipRef, onStatus, onFail }: ClipProps) {
  // 状態を受け取った時刻。読み込みが遅れた分だけ、再生位置を進めるために使う
  const receivedAt = useRef(0);
  // 音楽は、音を出す担当の画面だけで再生する
  const playing = media.running && !(format === "music" && muted);

  const sync = () => {
    const element = clipRef.current;
    if (!element || element.readyState < HTMLMediaElement.HAVE_METADATA) return;
    const elapsed = media.running ? (performance.now() - receivedAt.current) / 1000 : 0;
    const target = media.position + elapsed;
    const rewound = media.position < 0.05 && element.currentTime > 0.05;
    if (rewound || Math.abs(element.currentTime - target) > DRIFT_SECONDS) element.currentTime = target;

    if (!playing) {
      element.pause();
      return;
    }
    element.play().then(
      () => onStatus("ready"),
      (error: DOMException) => {
        // 再生が始まる前に止めた場合は AbortError になる
        if (error.name === "NotAllowedError") onStatus("blocked");
        else if (error.name !== "AbortError") onFail();
      },
    );
  };

  const applyRun = useEffectEvent(() => {
    receivedAt.current = performance.now();
    sync();
  });
  useEffect(() => applyRun(), [media.runId, playing]);

  return (
    <>
      <video
        ref={clipRef}
        src={mediaSrc(media.ref)}
        muted={muted}
        preload="auto"
        playsInline
        disablePictureInPicture
        hidden={format === "music"}
        onLoadedMetadata={(e) => {
          onStatus("ready", e.currentTarget.duration);
          sync();
        }}
        onError={onFail}
      />
      {format === "music" && (
        <div className={`music ${media.running ? "is-playing" : ""}`}>
          <div className="music-bars" aria-hidden>
            {Array.from({ length: 9 }, (_, i) => <i key={i} />)}
          </div>
          {media.running ? "再生中" : "停止中"}
        </div>
      )}
    </>
  );
}
