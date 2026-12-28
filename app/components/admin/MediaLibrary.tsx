import React, { useState } from "react";
import { ASSETS_MAX_COUNT, ASSETS_TOTAL_BYTES, ASSET_MAX_BYTES } from "../../../shared/media.mjs";
import type { Asset, AssetKind } from "../../../shared/types";

const KIND_LABELS: Record<AssetKind, string> = { image: "画像", video: "映像", audio: "音声" };
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)}MB`;
const limit = (bytes: number) => `${bytes / 1024 / 1024}MB`;

type UploadResult = { success: true; id: string; kind: AssetKind } | { success: false; message: string };

async function upload(file: File): Promise<UploadResult> {
  if (file.size > ASSET_MAX_BYTES) {
    return { success: false, message: `1件${limit(ASSET_MAX_BYTES)}までです。小さくしてからアップロードしてください。` };
  }
  try {
    const response = await fetch("/media", {
      method: "POST",
      headers: { "X-File-Name": encodeURIComponent(file.name) },
      body: file,
    });
    return await response.json();
  } catch {
    return { success: false, message: "アップロードできませんでした。通信状況を確認してください。" };
  }
}

interface MediaLibraryProps {
  assets: Asset[];
  onUploaded: (id: string, kind: AssetKind) => void;
  send: (event: string, payload?: object) => void;
}

/** サーバーに一時保存する素材のアップロード・一覧・削除 */
export function MediaLibrary({ assets, onUploaded, send }: MediaLibraryProps) {
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const used = assets.reduce((total, asset) => total + asset.size, 0);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const files = [...(input.files ?? [])];
    setUploading(true);
    const problems: string[] = [];
    for (const file of files) {
      const result = await upload(file);
      if (result.success) onUploaded(result.id, result.kind);
      else problems.push(`${file.name}: ${result.message}`);
    }
    setMessage(problems.join("\n"));
    setUploading(false);
    input.value = "";
  };

  return (
    <div className="p-4 bg-stone-50 rounded text-sm">
      <div className="flex items-center justify-between gap-4 mb-2">
        <p className="font-bold">
          アップロードした素材（{assets.length}/{ASSETS_MAX_COUNT}件、{mb(used)}/{limit(ASSETS_TOTAL_BYTES)}）
        </p>
        <label className="shrink-0 cursor-pointer px-3 py-1 bg-stone-600 text-white font-bold rounded hover:bg-stone-700 has-disabled:opacity-40 has-focus-visible:outline-3 has-focus-visible:outline-amber-500">
          {uploading ? "送信中..." : "素材を追加"}
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/gif,image/webp,image/avif,video/mp4,video/webm,audio/*"
            className="sr-only"
            disabled={uploading}
            onChange={handleFile}
          />
        </label>
      </div>
      {message && <p role="alert" className="mb-2 font-bold text-red-700 whitespace-pre-line">{message}</p>}
      {assets.length > 0 && (
        <ul className="max-h-40 overflow-y-auto divide-y divide-stone-200 mb-2">
          {assets.map((asset) => (
            <li key={asset.id} className="py-1 flex items-center gap-2">
              <span className="shrink-0 px-2 bg-stone-200 rounded">{KIND_LABELS[asset.kind]}</span>
              <span className="flex-1 min-w-0 truncate">{asset.name}</span>
              <span className="shrink-0 text-stone-500">{mb(asset.size)}</span>
              <button
                onClick={() => {
                  if (confirm(`「${asset.name}」を削除しますか？`)) send("deleteAsset", { id: asset.id });
                }}
                className="shrink-0 text-red-600 hover:underline"
              >
                削除
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-stone-500">
        1件{limit(ASSET_MAX_BYTES)}まで。サーバーが再起動・スリープすると消えるため、当日に登録してください。
      </p>
    </div>
  );
}
