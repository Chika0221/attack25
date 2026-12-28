import React, { useState } from "react";
import { FORMATS, checkMediaRef, uploadId } from "../../../shared/media.mjs";
import { parseQuestions } from "../../../shared/questions.mjs";
import { ANSWER_MAX, QUESTION_MAX } from "../../../shared/rules.mjs";
import type { Asset, AssetKind, BoardScreen, Format, MediaState, QuestionItem } from "../../../shared/types";
import { loadQuestions, saveQuestions, useQuestions } from "../../lib/questionStore";
import { MediaControls } from "./MediaControls";
import { MediaLibrary } from "./MediaLibrary";

const FORMAT_KEYS = Object.keys(FORMATS) as Format[];
const kindsOf = (format: Format): readonly string[] => FORMATS[format].kinds;

interface QuestionManagerProps {
  currentQuestionText: string;
  currentAnswerText: string;
  currentShowAnswer: boolean;
  currentFormat: Format;
  media: MediaState | null;
  boards: BoardScreen[];
  assets: Asset[];
  send: (event: string, payload?: object) => void;
}

export function QuestionManager({
  currentQuestionText, currentAnswerText, currentShowAnswer, currentFormat, media, boards, assets, send,
}: QuestionManagerProps) {
  const currentMedia = media?.ref ?? "";
  const [questionInput, setQuestionInput] = useState(currentQuestionText);
  const [answerInput, setAnswerInput] = useState(currentAnswerText);
  const [formatInput, setFormatInput] = useState<Format>(currentFormat);
  /** "upload:ID" か URL */
  const [mediaInput, setMediaInput] = useState(currentMedia);
  const questionList = useQuestions();

  const kinds = kindsOf(formatInput);
  const selectedId = uploadId(mediaInput);
  const isMissing = (ref = "") => {
    const id = uploadId(ref);
    return id !== null && !assets.some((asset) => asset.id === id);
  };

  // 表示中の問題が変わったら（初期ロードや他の司会者画面での操作）、入力欄を合わせる
  const current = JSON.stringify([currentQuestionText, currentAnswerText, currentFormat, currentMedia]);
  const [synced, setSynced] = useState(current);
  if (synced !== current) {
    setSynced(current);
    setQuestionInput(currentQuestionText);
    setAnswerInput(currentAnswerText);
    // クリアした時は、次の問題も同じ形式で作れるように残す
    if (currentQuestionText) setFormatInput(currentFormat);
    setMediaInput(currentMedia);
  }

  const save = (list: QuestionItem[]) => {
    const saved = saveQuestions(list);
    if (!saved) alert("問題リストをブラウザに保存できませんでした。");
    return saved;
  };

  /** 入力欄の内容を確かめる。使えなければ理由を知らせて null を返す */
  const readInputs = (): QuestionItem | null => {
    const problem =
      !questionInput.trim() ? "問題文を入力してください。"
      : formatInput === "text" ? null
      : isMissing(mediaInput) ? "この素材はサーバーに残っていません。もう一度アップロードして選び直してください。"
      : checkMediaRef(mediaInput.trim());
    if (problem) {
      alert(problem);
      return null;
    }
    const item = { question: questionInput, answer: answerInput };
    return formatInput === "text" ? item : { ...item, type: formatInput, media: mediaInput.trim() };
  };

  const handleShowQuestion = () => {
    const item = readInputs();
    if (!item) return;
    send("updateQuestion", {
      questionText: item.question,
      answerText: item.answer,
      showAnswer: false,
      format: item.type ?? "text",
      media: item.media,
    });
  };

  const handleAddToList = () => {
    const item = readInputs();
    if (item) save([...loadQuestions(), item]);
  };

  const handleFormatChange = (format: Format) => {
    setFormatInput(format);
    const asset = assets.find((a) => a.id === selectedId);
    if (asset && !kindsOf(format).includes(asset.kind)) setMediaInput("");
  };

  const handleUploaded = (id: string, kind: AssetKind) => {
    if (kinds.includes(kind)) setMediaInput((ref) => ref || `upload:${id}`);
  };

  const handleShowAnswer = () => {
    send("updateQuestion", { showAnswer: true });
  };

  const handleClear = () => {
    setQuestionInput("");
    setAnswerInput("");
    setMediaInput("");
    send("updateQuestion", {
      questionText: "",
      answerText: "",
      showAnswer: false,
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    try {
      const parsed = parseQuestions(JSON.parse(await file.text()));
      if (!parsed) {
        alert("JSONは配列形式である必要があります。\n例: [ { \"question\": \"問題\", \"answer\": \"答え\" } ]");
      } else {
        // 既存のリストに追加する
        const saved = parsed.items.length === 0 || save([...loadQuestions(), ...parsed.items]);
        if (saved && (parsed.skipped > 0 || parsed.items.length === 0)) {
          alert(`${parsed.items.length}問を読み込みました。問題文がない、長すぎる、形式や素材の指定が正しくない${parsed.skipped}件は除きました。`);
        }
      }
    } catch {
      alert("JSONの読み込みに失敗しました。正しいフォーマットか確認してください。");
    }
    input.value = ""; // 同じファイルを再度選択できるようにリセット
  };

  const handleSelectFromList = (item: QuestionItem) => {
    setQuestionInput(item.question);
    setAnswerInput(item.answer);
    setFormatInput(item.type ?? "text");
    setMediaInput(item.media ?? "");
  };

  const handleDeleteItem = (index: number) => {
    const newList = [...questionList];
    newList.splice(index, 1);
    save(newList);
  };

  const handleClearList = () => {
    if (confirm("問題リストをすべて削除しますか？")) {
      save([]);
    }
  };

  return (
    <div className="bg-white p-6 rounded-xl shadow-md border border-stone-200 mt-8">
      <h2 className="text-xl font-bold mb-4">問題・解答管理</h2>

      {media && <MediaControls format={currentFormat} media={media} boards={boards} send={send} />}

      <div className="mb-4">
        <label htmlFor="format" className="block text-sm font-bold text-stone-700 mb-1">形式</label>
        <select
          id="format"
          value={formatInput}
          onChange={(e) => handleFormatChange(e.target.value as Format)}
          className="w-full border border-stone-300 rounded p-2 bg-white"
        >
          {FORMAT_KEYS.map((key) => <option key={key} value={key}>{FORMATS[key].label}</option>)}
        </select>
      </div>

      {formatInput !== "text" && (
        <div className="mb-4">
          <label htmlFor="asset" className="block text-sm font-bold text-stone-700 mb-1">素材</label>
          <select
            id="asset"
            value={selectedId ?? ""}
            onChange={(e) => setMediaInput(e.target.value && `upload:${e.target.value}`)}
            className="w-full border border-stone-300 rounded p-2 bg-white"
          >
            <option value="">URLを指定する</option>
            {isMissing(mediaInput) && <option value={selectedId ?? ""}>（サーバーに残っていません。再登録が必要です）</option>}
            {assets.filter((a) => kinds.includes(a.kind)).map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          {!selectedId && (
            <>
              <input
                id="media-url"
                type="url"
                aria-label="素材のURL"
                value={mediaInput}
                onChange={(e) => setMediaInput(e.target.value)}
                className="mt-2 w-full border border-stone-300 rounded p-2"
                placeholder="https://example.com/file.jpg"
              />
              <p className="mt-1 text-xs text-stone-500">
                ファイルそのもののURLを入れてください。YouTubeなどのページのURLは使えません。
              </p>
            </>
          )}
        </div>
      )}

      <div className="mb-4">
        <label className="block text-sm font-bold text-stone-700 mb-1">問題文</label>
        <textarea
          value={questionInput}
          onChange={(e) => setQuestionInput(e.target.value)}
          className="w-full border border-stone-300 rounded p-2"
          rows={3}
          maxLength={QUESTION_MAX}
          placeholder="問題をここに入力してください..."
        />
      </div>

      <div className="mb-4">
        <label className="block text-sm font-bold text-stone-700 mb-1">解答</label>
        <input
          type="text"
          value={answerInput}
          onChange={(e) => setAnswerInput(e.target.value)}
          className="w-full border border-stone-300 rounded p-2"
          maxLength={ANSWER_MAX}
          placeholder="解答をここに入力してください..."
        />
      </div>

      <div className="flex gap-2 mb-6">
        <button
          onClick={handleShowQuestion}
          className="px-4 py-2 bg-blue-600 text-white font-bold rounded hover:bg-blue-700 flex-1"
        >
          問題を表示
        </button>
        <button
          onClick={handleShowAnswer}
          className="px-4 py-2 bg-green-600 text-white font-bold rounded hover:bg-green-700 flex-1"
        >
          解答を表示
        </button>
        <button
          onClick={handleClear}
          className="px-4 py-2 bg-stone-400 text-white font-bold rounded hover:bg-stone-500"
        >
          クリア
        </button>
      </div>

      <button
        onClick={handleAddToList}
        className="mb-6 px-4 py-2 w-full bg-stone-200 font-bold rounded hover:bg-stone-300"
      >
        入力した問題をリストに追加
      </button>

      <MediaLibrary assets={assets} onUploaded={handleUploaded} send={send} />

      <hr className="my-6 border-stone-200" />

      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold">問題リスト</h3>
        <div className="flex gap-2">
          <label className="cursor-pointer px-3 py-1 bg-stone-600 text-white text-sm font-bold rounded hover:bg-stone-700">
            JSONをインポート
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleFileUpload}
            />
          </label>
          {questionList.length > 0 && (
            <button
              onClick={handleClearList}
              className="px-3 py-1 bg-red-500 text-white text-sm font-bold rounded hover:bg-red-600"
            >
              リストクリア
            </button>
          )}
        </div>
      </div>

      {questionList.length > 0 ? (
        <div className="max-h-60 overflow-y-auto border border-stone-200 rounded divide-y divide-stone-200">
          {questionList.map((item, index) => (
            <div key={index} className="p-3 hover:bg-stone-50 flex items-start justify-between gap-4">
              <div 
                className="flex-1 cursor-pointer"
                onClick={() => handleSelectFromList(item)}
              >
                <div className="text-sm font-bold text-stone-800 line-clamp-2">
                  {item.type && <span className="mr-1 px-1 bg-amber-200 rounded">{FORMATS[item.type].label}</span>}
                  Q: {item.question}
                </div>
                <div className="text-sm text-stone-500 truncate mt-1">A: {item.answer}</div>
                {isMissing(item.media) && (
                  <div className="text-xs font-bold text-red-700">素材がサーバーに残っていません。再登録してください</div>
                )}
              </div>
              <button
                onClick={() => handleDeleteItem(index)}
                className="text-red-500 hover:text-red-700 p-1"
                title="削除"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center p-6 bg-stone-50 rounded text-stone-500 text-sm">
          問題がありません。<br/>
          JSONファイルからインポートしてください。<br/>
          <span className="text-xs mt-2 block opacity-70">
            {'※形式: [ { "question": "問題文", "answer": "答え" } ]'}
          </span>
        </div>
      )}

      <div className="mt-6 p-4 bg-stone-50 rounded text-sm text-stone-600">
        <p><strong>現在の状態:</strong></p>
        <p>問題表示: {currentQuestionText ? "あり" : "なし"}</p>
        <p>解答表示: {currentShowAnswer ? "あり" : "なし"}</p>
      </div>
    </div>
  );
}
