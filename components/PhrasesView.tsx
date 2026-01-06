
import React, { useState } from 'react';
import { Phrase } from '../types';
import { GoogleGenAI, Modality } from '@google/genai';
import { decode, decodeAudioData } from '../utils/audioUtils';
import { PlayIcon } from './Icons';

const COMMON_PHRASES: Omit<Phrase, 'armenian'>[] = [
  { phonetic: "Barev", english: "Hello" },
  { phonetic: "Inchpes es?", english: "How are you?" },
  { phonetic: "Lav em", english: "I am well" },
  { phonetic: "Shnorhakalutyun", english: "Thank you" },
  { phonetic: "Khndrem", english: "You're welcome" },
  { phonetic: "Ayo", english: "Yes" },
  { phonetic: "Voch", english: "No" },
  { phonetic: "Tstesutyun", english: "Goodbye" },
  { phonetic: "Hacheli e", english: "Nice to meet you" },
  { phonetic: "Knerek", english: "Excuse me" },
];

const PhrasesView: React.FC = () => {
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);

  const playTTS = async (text: string, idx: number) => {
    if (playingIdx !== null) return;
    setPlayingIdx(idx);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: `Pronounce clearly: ${text}` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
        },
      });
      const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (audioData) {
        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const buf = await decodeAudioData(decode(audioData), ctx, 24000, 1);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.onended = () => setPlayingIdx(null);
        src.start(0);
      } else {
        setPlayingIdx(null);
      }
    } catch (e) {
      console.error(e);
      setPlayingIdx(null);
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div className="space-y-1">
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">English Dictionary</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">Essential Conversational Phonetics</p>
      </div>

      <div className="grid grid-cols-1 gap-3">
        {COMMON_PHRASES.map((phrase, idx) => (
          <div key={idx} className="bg-white dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 flex items-center justify-between shadow-sm hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
            <div className="flex items-center space-x-4">
              <button 
                onClick={() => playTTS(phrase.phonetic, idx)}
                className={`p-2 rounded-full transition-all ${playingIdx === idx ? 'bg-blue-600 text-white animate-pulse' : 'bg-blue-50 dark:bg-slate-700 text-blue-600 dark:text-blue-400'}`}
              >
                <PlayIcon className="w-4 h-4" />
              </button>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">
                  {phrase.phonetic}
                </h3>
                <p className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                  Phonetic
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 px-3 py-1 rounded-full">
                {phrase.english}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default PhrasesView;
