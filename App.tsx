
import React, { useState, useEffect } from 'react';
import { Tab, Interaction, PracticeItem } from './types';
import TutorView from './components/TutorView';
import HistoryView from './components/HistoryView';
import PhrasesView from './components/PhrasesView';
import PracticeView from './components/PracticeView';
import { 
  BookOpenIcon, 
  ChatBubbleLeftRightIcon, 
  ClockIcon,
  AcademicCapIcon,
  SunIcon,
  MoonIcon
} from './components/Icons';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>(Tab.TUTOR);
  const [history, setHistory] = useState<Interaction[]>(() => {
    const saved = localStorage.getItem('am_tutor_history');
    return saved ? JSON.parse(saved).map((i: any) => ({ ...i, timestamp: new Date(i.timestamp) })) : [];
  });
  const [practiceItems, setPracticeItems] = useState<PracticeItem[]>(() => {
    const saved = localStorage.getItem('am_tutor_practice');
    return saved ? JSON.parse(saved).map((i: any) => ({ ...i, timestamp: new Date(i.timestamp) })) : [];
  });
  const [isDarkMode, setIsDarkMode] = useState(() => {
    return localStorage.getItem('am_tutor_theme') === 'dark' || 
           (!localStorage.getItem('am_tutor_theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  useEffect(() => {
    localStorage.setItem('am_tutor_history', JSON.stringify(history));
  }, [history]);

  useEffect(() => {
    localStorage.setItem('am_tutor_practice', JSON.stringify(practiceItems));
  }, [practiceItems]);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('am_tutor_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('am_tutor_theme', 'light');
    }
  }, [isDarkMode]);

  const addInteraction = (userInput: string, aiResponse: string) => {
    const newInteraction: Interaction = {
      id: Math.random().toString(36).substring(7),
      timestamp: new Date(),
      userInput,
      aiResponse,
    };
    setHistory(prev => [newInteraction, ...prev]);
  };

  const addPracticeItem = (phonetic: string, english: string, guide?: string) => {
    const newItem: PracticeItem = {
      id: Math.random().toString(36).substring(7),
      phonetic,
      english,
      pronunciationGuide: guide,
      timestamp: new Date(),
    };
    setPracticeItems(prev => {
      if (prev.some(item => item.phonetic.toLowerCase() === phonetic.toLowerCase())) {
        return prev;
      }
      return [newItem, ...prev];
    });
  };

  return (
    <div className="flex flex-col h-screen max-w-md mx-auto bg-white dark:bg-slate-900 shadow-xl relative overflow-hidden transition-colors">
      {/* Header */}
      <header className="bg-gradient-am p-6 text-white text-center rounded-b-3xl shadow-lg relative">
        <h1 className="text-2xl font-bold tracking-tight">Armenian Tutor AI</h1>
        <p className="text-sm opacity-90 mt-1">English-First Phonetics</p>
        
        <button 
          onClick={() => setIsDarkMode(!isDarkMode)}
          className="absolute top-4 right-4 p-2 bg-white/20 rounded-full hover:bg-white/30 transition-colors"
          title={isDarkMode ? "Eco Light Mode" : "Eco Dark Mode (OLED Saving)"}
        >
          {isDarkMode ? <SunIcon className="w-5 h-5" /> : <MoonIcon className="w-5 h-5" />}
        </button>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto pb-24">
        {activeTab === Tab.TUTOR && (
          <TutorView 
            onInteractionComplete={addInteraction} 
            onNewWord={addPracticeItem} 
          />
        )}
        {activeTab === Tab.HISTORY && <HistoryView history={history} />}
        {activeTab === Tab.PHRASES && <PhrasesView />}
        {activeTab === Tab.PRACTICE && <PracticeView items={practiceItems} />}
      </main>

      {/* Navigation Footer */}
      <nav className="absolute bottom-0 left-0 right-0 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex justify-around items-center p-3 shadow-2xl transition-colors">
        <button 
          onClick={() => setActiveTab(Tab.PHRASES)}
          className={`flex flex-col items-center p-2 rounded-xl transition-all ${activeTab === Tab.PHRASES ? 'text-blue-600 bg-blue-50 dark:bg-blue-900/20' : 'text-slate-400'}`}
        >
          <BookOpenIcon className="w-6 h-6" />
          <span className="text-[10px] font-medium mt-1">Dictionary</span>
        </button>
        
        <button 
          onClick={() => setActiveTab(Tab.PRACTICE)}
          className={`flex flex-col items-center p-2 rounded-xl transition-all ${activeTab === Tab.PRACTICE ? 'text-blue-600 bg-blue-50 dark:bg-blue-900/20' : 'text-slate-400'}`}
        >
          <AcademicCapIcon className="w-6 h-6" />
          <span className="text-[10px] font-medium mt-1">Practice</span>
        </button>

        <button 
          onClick={() => setActiveTab(Tab.TUTOR)}
          className={`flex flex-col items-center p-4 -mt-8 rounded-full shadow-lg transition-all ${activeTab === Tab.TUTOR ? 'bg-blue-600 text-white scale-110 shadow-blue-500/50' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}
        >
          <ChatBubbleLeftRightIcon className="w-8 h-8" />
        </button>

        <button 
          onClick={() => setActiveTab(Tab.HISTORY)}
          className={`flex flex-col items-center p-2 rounded-xl transition-all ${activeTab === Tab.HISTORY ? 'text-blue-600 bg-blue-50 dark:bg-blue-900/20' : 'text-slate-400'}`}
        >
          <ClockIcon className="w-6 h-6" />
          <span className="text-[10px] font-medium mt-1">History</span>
        </button>
      </nav>
    </div>
  );
};

export default App;
