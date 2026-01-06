
import React, { useState, useRef } from 'react';
import { PracticeItem } from '../types';
import { PlayIcon, AcademicCapIcon, MicIcon, StopIcon } from './Icons';
import { GoogleGenAI, Type, Modality } from '@google/genai';
import { decode, decodeAudioData } from '../utils/audioUtils';

interface PracticeViewProps {
  items: PracticeItem[];
}

interface Evaluation {
  score: number;
  feedback: string;
}

const PRONUNCIATION_RULES = [
  { rule: "'KH'", sound: "Like clearing your throat or the 'ch' in Bach." },
  { rule: "'GH'", sound: "Like a French 'r' or gargling water." },
  { rule: "'V'", sound: "Always like 'v' in 'van', never 'w'." },
  { rule: "'TS'", sound: "Like the 'ts' at the end of 'cats'." },
  { rule: "'DZ'", sound: "Like the 'ds' in 'roads'." },
];

const PracticeView: React.FC<PracticeViewProps> = ({ items }) => {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playingGuideId, setPlayingGuideId] = useState<string | null>(null);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [evaluations, setEvaluations] = useState<Record<string, Evaluation>>({});
  const [isPlayingAll, setIsPlayingAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioCacheRef = useRef<Map<string, AudioBuffer>>(new Map());

  const getAudioContext = () => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    return audioCtxRef.current;
  };

  const callWithRetry = async (fn: () => Promise<any>, maxRetries = 5) => {
    let lastError: any;
    for (let i = 0; i < maxRetries; i++) {
      try {
        return await fn();
      } catch (err: any) {
        lastError = err;
        const isQuotaError = err.message?.includes('429') || err.status === 429;
        if (isQuotaError && i < maxRetries - 1) {
          const delay = Math.pow(3, i) * 2000 + Math.random() * 1000;
          await new Promise(r => setTimeout(r, delay));
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  };

  const playTTS = async (item: PracticeItem): Promise<void> => {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') await ctx.resume();
    setPlayingId(item.id);
    setErrorMsg(null);
    try {
      let buffer: AudioBuffer;
      if (audioCacheRef.current.has(item.id)) {
        buffer = audioCacheRef.current.get(item.id)!;
      } else {
        const audioData = await callWithRetry(async () => {
          const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
          const response = await ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{ parts: [{ text: `Pronounce the Armenian word "${item.phonetic}" very clearly.` }] }],
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
              },
            },
          });
          return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        });
        if (!audioData) throw new Error("No audio data returned");
        buffer = await decodeAudioData(decode(audioData), ctx, 24000, 1);
        audioCacheRef.current.set(item.id, buffer);
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      return new Promise((resolve) => {
        source.onended = () => { setPlayingId(null); resolve(); };
        source.start(0);
      });
    } catch (err: any) {
      setErrorMsg("Playback failed.");
    } finally {
      setPlayingId(null);
    }
  };

  const playGuideTTS = async (item: PracticeItem): Promise<void> => {
    if (!item.pronunciationGuide) return;
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') await ctx.resume();
    setPlayingGuideId(item.id);
    setErrorMsg(null);
    try {
      let buffer: AudioBuffer;
      const cacheKey = `guide-${item.id}`;
      if (audioCacheRef.current.has(cacheKey)) {
        buffer = audioCacheRef.current.get(cacheKey)!;
      } else {
        const audioData = await callWithRetry(async () => {
          const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
          const response = await ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{ parts: [{ text: `Read clearly: ${item.pronunciationGuide}` }] }],
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
              },
            },
          });
          return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        });
        if (!audioData) throw new Error("No audio data returned");
        buffer = await decodeAudioData(decode(audioData), ctx, 24000, 1);
        audioCacheRef.current.set(cacheKey, buffer);
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      return new Promise((resolve) => {
        source.onended = () => { setPlayingGuideId(null); resolve(); };
        source.start(0);
      });
    } catch (err: any) {
      setErrorMsg("Failed to play guide.");
    } finally {
      setPlayingGuideId(null);
    }
  };

  const startRecording = async (id: string) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      mediaRecorder.onstop = () => evaluatePronunciation(id, new Blob(audioChunksRef.current, { type: 'audio/webm' }));
      mediaRecorder.start();
      setRecordingId(id);
    } catch (err) {
      setErrorMsg("Microphone error.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      setRecordingId(null);
    }
  };

  const evaluatePronunciation = async (id: string, blob: Blob) => {
    const item = items.find(i => i.id === id);
    if (!item) return;
    setEvaluatingId(id);
    setErrorMsg(null);
    try {
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve) => {
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
      });
      reader.readAsDataURL(blob);
      const base64Audio = await base64Promise;
      const response = await callWithRetry(async () => {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        return await ai.models.generateContent({
          model: 'gemini-3-flash-preview',
          contents: [{
            role: 'user',
            parts: [
              { 
                text: `Analyze the pronunciation of the Armenian word phonetically written as "${item.phonetic}". 
                Compare the audio to correct Armenian pronunciation.
                1. Provide a score from 1 to 10.
                2. In the feedback, pinpoint exactly which sounds were mispronounced (e.g., "The 'kh' was too soft, sounding like 'h'").
                3. Suggest a Targeted Exercise (e.g., "Practice breathing out sharply while saying 'Bach' to strengthen your 'kh'").
                Keep total feedback concise and helpful.` 
              },
              { inlineData: { mimeType: 'audio/webm', data: base64Audio } }
            ]
          }],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: { 
                score: { type: Type.NUMBER }, 
                feedback: { type: Type.STRING } 
              },
              required: ['score', 'feedback']
            }
          }
        });
      });
      const result = JSON.parse(response.text || '{}');
      setEvaluations(prev => ({ ...prev, [id]: result }));
    } catch (err: any) {
      if (err.message?.includes('429')) setErrorMsg("Quota exceeded for evaluation.");
    } finally {
      setEvaluatingId(null);
    }
  };

  const playAll = async () => {
    if (isPlayingAll || items.length === 0) return;
    const ctx = getAudioContext();
    await ctx.resume();
    setIsPlayingAll(true);
    for (const item of items) {
      await playTTS(item);
      await new Promise(r => setTimeout(r, 2000));
    }
    setIsPlayingAll(false);
  };

  return (
    <div className="p-6 space-y-8">
      <section className="bg-blue-600 dark:bg-amBlue rounded-3xl p-6 shadow-xl text-white space-y-4">
        <div className="flex items-center space-x-3">
          <AcademicCapIcon className="w-6 h-6" />
          <h2 className="text-lg font-bold">Pronunciation Guide</h2>
        </div>
        <div className="space-y-3">
          {PRONUNCIATION_RULES.map((rule, i) => (
            <div key={i} className="flex items-start space-x-3 text-xs bg-blue-700/50 dark:bg-white/10 p-3 rounded-xl border border-blue-400/30">
              <span className="font-black text-blue-200 dark:text-blue-100 min-w-[30px]">{rule.rule}</span>
              <span className="opacity-90 leading-tight">{rule.sound}</span>
            </div>
          ))}
        </div>
      </section>

      {errorMsg && (
        <div className="bg-red-50 dark:bg-red-900/20 border-l-4 border-red-500 p-4 rounded-xl text-red-700 dark:text-red-400 text-xs font-medium">
          {errorMsg}
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Practice English</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Record and compare to AI</p>
        </div>
        <button
          onClick={playAll}
          disabled={isPlayingAll || items.length === 0}
          className={`flex items-center space-x-2 px-4 py-2 rounded-full font-bold text-xs shadow-md transition-all active:scale-95 ${
            isPlayingAll || items.length === 0 ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500' : 'bg-orange-500 dark:bg-amOrange text-white'
          }`}
        >
          {isPlayingAll ? <div className="w-3 h-3 border-2 border-t-transparent border-white rounded-full animate-spin"></div> : <PlayIcon className="w-4 h-4" />}
          <span>{isPlayingAll ? "Playing All..." : "Play All"}</span>
        </button>
      </div>

      <div className="space-y-4 pb-12">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-slate-400 dark:text-slate-600">
             <AcademicCapIcon className="w-12 h-12 opacity-20 mb-4" />
             <p className="text-sm text-center italic">Learn words in Tutor to start practicing!</p>
          </div>
        ) : items.map((item) => (
          <div key={item.id} className="bg-white dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4 transition-all">
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <h3 className="text-2xl font-black text-blue-600 dark:text-blue-400 uppercase">{item.phonetic}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 font-bold italic">English: {item.english}</p>
              </div>
              <div className="flex space-x-2">
                <button
                  onClick={() => !isPlayingAll && playTTS(item)}
                  disabled={playingId === item.id || isPlayingAll || recordingId === item.id}
                  className={`p-3 rounded-full transition-colors ${playingId === item.id ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-400' : 'bg-blue-50 dark:bg-slate-800 text-blue-500 hover:bg-blue-500 hover:text-white'}`}
                >
                  {playingId === item.id ? <div className="w-5 h-5 border-2 border-t-transparent border-current rounded-full animate-spin"></div> : <PlayIcon className="w-5 h-5" />}
                </button>
                <button
                  onClick={() => recordingId === item.id ? stopRecording() : startRecording(item.id)}
                  disabled={playingId !== null || isPlayingAll || evaluatingId === item.id}
                  className={`p-3 rounded-full transition-colors ${recordingId === item.id ? 'bg-red-500 text-white animate-pulse' : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-red-500 hover:text-white'}`}
                >
                  {recordingId === item.id ? <StopIcon className="w-5 h-5" /> : <MicIcon className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {item.pronunciationGuide && (
              <div className="bg-slate-50 dark:bg-slate-800/80 border-l-4 border-slate-300 dark:border-slate-700 p-3 rounded-r-xl flex items-start justify-between gap-3">
                <div className="flex-1">
                  <p className="text-[10px] font-black text-slate-500 dark:text-slate-500 uppercase tracking-widest mb-1">Guide</p>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-medium">{item.pronunciationGuide}</p>
                </div>
                <button
                  onClick={() => playGuideTTS(item)}
                  disabled={playingGuideId === item.id || isPlayingAll}
                  className={`mt-4 p-2 rounded-full transition-all ${
                    playingGuideId === item.id 
                      ? 'bg-blue-200 dark:bg-blue-900 text-blue-600 animate-pulse' 
                      : 'bg-white dark:bg-slate-700 text-blue-500 dark:text-blue-400 shadow-sm hover:shadow-md'
                  }`}
                  title="Listen to guide"
                >
                  {playingGuideId === item.id ? (
                    <div className="w-4 h-4 border-2 border-t-transparent border-current rounded-full animate-spin"></div>
                  ) : (
                    <PlayIcon className="w-4 h-4" />
                  )}
                </button>
              </div>
            )}

            {evaluatingId === item.id && (
              <div className="flex items-center justify-center p-4 bg-blue-50 dark:bg-blue-900/10 rounded-xl space-x-2">
                 <div className="w-4 h-4 border-2 border-t-transparent border-blue-500 rounded-full animate-spin"></div>
                 <span className="text-xs font-bold text-blue-500">Evaluating...</span>
              </div>
            )}

            {evaluations[item.id] && !evaluatingId && (
              <div className={`p-4 rounded-xl border-t-4 transition-all ${evaluations[item.id].score >= 8 ? 'bg-green-50 dark:bg-green-900/10 border-green-500' : 'bg-orange-50 dark:bg-orange-900/10 border-orange-500'}`}>
                 <div className="flex justify-between items-center mb-1">
                   <p className="text-[10px] font-black uppercase text-slate-400">Analysis & Exercises</p>
                   <span className="text-xs font-black">{evaluations[item.id].score}/10</span>
                 </div>
                 <p className="text-xs font-medium text-slate-800 dark:text-slate-200 italic leading-relaxed">"{evaluations[item.id].feedback}"</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default PracticeView;
