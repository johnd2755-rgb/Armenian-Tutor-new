
import React, { useState } from 'react';
import { Interaction } from '../types';
import { PlayIcon } from './Icons';
import { GoogleGenAI, Modality } from '@google/genai';
import { decode, decodeAudioData } from '../utils/audioUtils';

interface HistoryViewProps {
  history: Interaction[];
}

const HistoryView: React.FC<HistoryViewProps> = ({ history }) => {
  const [playingId, setPlayingId] = useState<string | null>(null);

  const playTTS = async (text: string, id: string) => {
    if (playingId) return;
    setPlayingId(id);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text }] }],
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
        src.onended = () => setPlayingId(null);
        src.start(0);
      } else {
        setPlayingId(null);
      }
    } catch (e) {
      console.error(e);
      setPlayingId(null);
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Learning History</h2>
        <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-3 py-1 rounded-full text-xs font-semibold">
          {history.length} Sessions
        </span>
      </div>

      {history.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-slate-400 dark:text-slate-600 space-y-4">
          <div className="w-20 h-20 bg-slate-50 dark:bg-slate-800 rounded-full flex items-center justify-center">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-10 h-10">
              <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
            </svg>
          </div>
          <p className="text-sm">No conversations yet.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {history.map((item) => (
            <div key={item.id} className="bg-white dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3 hover:shadow-md transition-all">
              <div className="flex justify-between items-center text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider">
                <span>{item.timestamp.toLocaleDateString()}</span>
                <span>{item.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
              
              <div className="space-y-4">
                <div className="flex space-x-3">
                  <div className="w-1 bg-slate-200 dark:bg-slate-700 rounded-full"></div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-500 mb-1">YOU SAID</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed italic">"{item.userInput.trim() || '...'}"</p>
                  </div>
                </div>

                <div className="flex space-x-3 relative">
                  <div className="w-1 bg-blue-400 dark:bg-blue-600 rounded-full"></div>
                  <div className="flex-1">
                    <div className="flex justify-between items-start">
                      <p className="text-xs font-bold text-blue-500 dark:text-blue-400 mb-1">TUTOR EXPLAINED</p>
                      <button 
                        onClick={() => playTTS(item.aiResponse, item.id)}
                        className={`p-1 rounded-full transition-all ${playingId === item.id ? 'text-blue-600 animate-pulse' : 'text-slate-400 hover:text-blue-500'}`}
                      >
                        <PlayIcon className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">{item.aiResponse.trim() || '...'}</p>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default HistoryView;
