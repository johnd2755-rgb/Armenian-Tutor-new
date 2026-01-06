
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { GoogleGenAI, Modality, LiveServerMessage, Type } from '@google/genai';
import { encode, decode, decodeAudioData } from '../utils/audioUtils';
import { MicIcon, StopIcon, PlayIcon } from './Icons';

interface TutorViewProps {
  onInteractionComplete: (userInput: string, aiResponse: string) => void;
  onNewWord: (phonetic: string, english: string, guide?: string) => void;
}

const TutorView: React.FC<TutorViewProps> = ({ onInteractionComplete, onNewWord }) => {
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [currentTranscription, setCurrentTranscription] = useState('');
  const [aiTranscription, setAiTranscription] = useState('');
  const [status, setStatus] = useState<string>('Ready to talk?');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isPlayingAiTts, setIsPlayingAiTts] = useState(false);

  const sessionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  
  const userTextRef = useRef<string>('');
  const aiTextRef = useRef<string>('');
  const currentTurnAiTextRef = useRef<string>('');

  const callWithRetry = async (fn: () => Promise<any>, maxRetries = 5) => {
    let lastError: any;
    for (let i = 0; i < maxRetries; i++) {
      try {
        return await fn();
      } catch (err: any) {
        lastError = err;
        const isQuotaError = err.message?.includes('429') || err.status === 429;
        if (isQuotaError && i < maxRetries - 1) {
          const delay = Math.pow(2.5, i) * 2000 + Math.random() * 1000;
          await new Promise(r => setTimeout(r, delay));
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  };

  const playAiTextTTS = async (text: string) => {
    if (!text || isPlayingAiTts) return;
    setIsPlayingAiTts(true);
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
        src.onended = () => setIsPlayingAiTts(false);
        src.start(0);
      }
    } catch (e) {
      console.error(e);
      setIsPlayingAiTts(false);
    }
  };

  const getSuggestions = useCallback(async (lastTurn: string) => {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Based on this Armenian lesson conversation snippet: "${lastTurn}", suggest 3 short things the student might want to ask next in English. Return as a simple JSON array of strings.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: { type: Type.STRING }
          }
        }
      });
      const result = JSON.parse(response.text || '[]');
      setSuggestions(result.slice(0, 3));
    } catch (e) {
      console.error("Suggestions error:", e);
    }
  }, []);

  const extractVocabulary = useCallback(async (text: string) => {
    if (!text.trim()) return;
    try {
      await callWithRetry(async () => {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const response = await ai.models.generateContent({
          model: 'gemini-3-flash-preview',
          contents: `Analyze this tutor response and extract any Armenian vocabulary taught. 
          For each word, explain EXACTLY how to position the mouth/tongue to pronounce it correctly for an English speaker.
          Use ONLY English letters for phonetics. 
          Snippet: "${text}"
          Return JSON list: [{"phonetic": "...", "english": "...", "guide": "..."}]`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phonetic: { type: Type.STRING },
                  english: { type: Type.STRING },
                  guide: { type: Type.STRING },
                },
                required: ['phonetic', 'english', 'guide']
              }
            }
          }
        });
        const words = JSON.parse(response.text || '[]');
        words.forEach((w: any) => onNewWord(w.phonetic, w.english, w.guide));
      });
    } catch (err: any) {
      console.error("Extraction error:", err);
    }
  }, [onNewWord]);

  const stopSession = useCallback(() => {
    if (sessionRef.current) {
      sessionRef.current.close?.();
      sessionRef.current = null;
    }
    if (audioContextRef.current) audioContextRef.current.close();
    if (outputAudioContextRef.current) outputAudioContextRef.current.close();
    
    if (userTextRef.current || aiTextRef.current) {
        onInteractionComplete(userTextRef.current.trim() || "Voice Chat", aiTextRef.current.trim() || "Tutor Session");
    }

    setIsSessionActive(false);
    setStatus('Ready to talk?');
    userTextRef.current = '';
    aiTextRef.current = '';
    currentTurnAiTextRef.current = '';
    setCurrentTranscription('');
    setAiTranscription('');
    setSuggestions([]);
  }, [onInteractionComplete]);

  const startSession = async () => {
    try {
      setStatus('Connecting...');
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      
      await outputCtx.resume();
      audioContextRef.current = inputCtx;
      outputAudioContextRef.current = outputCtx;
      
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const outputNode = outputCtx.createGain();
      outputNode.connect(outputCtx.destination);

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-09-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: 'You are an Armenian tutor for English speakers. DO NOT use Armenian script. ALWAYS use English phonetics. Every time you teach a word, explain the pronunciation guide (tongue/mouth position) very clearly. Keep explanations concise.',
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
        },
        callbacks: {
          onopen: () => {
            setIsSessionActive(true);
            setStatus('Listening...');
            const source = inputCtx.createMediaStreamSource(stream);
            const scriptProcessor = inputCtx.createScriptProcessor(4096, 1, 1);
            scriptProcessor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const int16 = new Int16Array(inputData.length);
              for (let i = 0; i < inputData.length; i++) int16[i] = inputData[i] * 32768;
              sessionPromise.then((s) => s.sendRealtimeInput({ 
                media: { data: encode(new Uint8Array(int16.buffer)), mimeType: 'audio/pcm;rate=16000' } 
              }));
            };
            source.connect(scriptProcessor);
            scriptProcessor.connect(inputCtx.destination);
          },
          onmessage: async (m: LiveServerMessage) => {
            const audio = m.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (audio) {
              const ctx = outputAudioContextRef.current!;
              if (ctx.state === 'suspended') await ctx.resume();
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
              const buf = await decodeAudioData(decode(audio), ctx, 24000, 1);
              const src = ctx.createBufferSource();
              src.buffer = buf;
              src.connect(outputNode);
              src.addEventListener('ended', () => sourcesRef.current.delete(src));
              src.start(nextStartTimeRef.current);
              nextStartTimeRef.current += buf.duration;
              sourcesRef.current.add(src);
            }
            if (m.serverContent?.inputTranscription) {
              userTextRef.current += m.serverContent.inputTranscription.text;
              setCurrentTranscription(userTextRef.current);
            }
            if (m.serverContent?.outputTranscription) {
              aiTextRef.current += m.serverContent.outputTranscription.text;
              currentTurnAiTextRef.current += m.serverContent.outputTranscription.text;
              setAiTranscription(aiTextRef.current);
            }
            if (m.serverContent?.turnComplete) {
              extractVocabulary(currentTurnAiTextRef.current);
              getSuggestions(currentTurnAiTextRef.current);
              currentTurnAiTextRef.current = '';
            }
            if (m.serverContent?.interrupted) {
              sourcesRef.current.forEach(s => { try { s.stop(); } catch(e) {} });
              sourcesRef.current.clear();
              nextStartTimeRef.current = 0;
            }
          },
          onerror: () => stopSession(),
          onclose: () => setIsSessionActive(false)
        }
      });
      sessionRef.current = await sessionPromise;
    } catch (err) {
      console.error(err);
      setStatus('Could not start.');
    }
  };

  return (
    <div className="flex flex-col items-center justify-start h-full p-6 space-y-6 overflow-y-auto">
      <div className="flex flex-col items-center justify-center w-full space-y-6 text-center py-8">
        <div className={`w-32 h-32 rounded-full flex items-center justify-center transition-all duration-500 ${isSessionActive ? 'bg-orange-100 dark:bg-amOrange/20 ring-8 ring-orange-50 dark:ring-amOrange/10 pulse-mic' : 'bg-slate-100 dark:bg-slate-800'}`}>
          <MicIcon className={`w-12 h-12 ${isSessionActive ? 'text-orange-600 dark:text-amOrange' : 'text-slate-400 dark:text-slate-500'}`} />
        </div>
        <div className="space-y-1">
          <h2 className={`text-xl font-bold ${isSessionActive ? 'text-orange-600 dark:text-amOrange' : 'text-slate-500 dark:text-slate-400'}`}>{status}</h2>
          <p className="text-xs text-slate-400 dark:text-slate-500 uppercase tracking-widest font-bold">Voice Session</p>
        </div>
      </div>

      {isSessionActive && (
        <div className="w-full space-y-4 animate-in fade-in duration-500">
          <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded-xl text-xs text-slate-500 dark:text-slate-400 italic max-h-20 overflow-y-auto border border-slate-100 dark:border-slate-700">
            {currentTranscription || "Listening for your voice..."}
          </div>
          
          <div className="relative">
            <div className="bg-blue-600 dark:bg-amBlue p-5 rounded-2xl text-sm text-white shadow-xl min-h-[80px] leading-relaxed">
              {aiTranscription || "I'm ready! Speak in English and I'll teach you the Armenian equivalent."}
              {aiTranscription && (
                <button 
                  onClick={() => playAiTextTTS(aiTranscription)}
                  className={`absolute bottom-2 right-2 p-2 bg-white/20 rounded-full hover:bg-white/30 transition-all ${isPlayingAiTts ? 'animate-pulse' : ''}`}
                >
                  <PlayIcon className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {suggestions.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Try asking:</p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((s, idx) => (
                  <button 
                    key={idx}
                    className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-full text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-sm"
                    onClick={() => {
                        // In a real app we might send this text, but here we just show it for the user to say
                        console.log("Suggestion clicked:", s);
                    }}
                  >
                    "{s}"
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="w-full pt-4">
        <button 
          onClick={isSessionActive ? stopSession : startSession}
          className={`w-full py-4 rounded-2xl font-bold shadow-xl flex items-center justify-center space-x-2 transition-all active:scale-95 ${isSessionActive ? 'bg-red-500 dark:bg-amRed text-white shadow-red-500/20' : 'bg-blue-600 dark:bg-amBlue text-white shadow-blue-500/20'}`}
        >
          {isSessionActive ? <><StopIcon className="w-5 h-5" /><span>Stop Session</span></> : <><MicIcon className="w-5 h-5" /><span>Start Learning</span></>}
        </button>
      </div>
    </div>
  );
};

export default TutorView;
