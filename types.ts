
export interface Interaction {
  id: string;
  timestamp: Date;
  userInput: string;
  aiResponse: string;
}

export enum Tab {
  TUTOR = 'TUTOR',
  HISTORY = 'HISTORY',
  PHRASES = 'PHRASES',
  PRACTICE = 'PRACTICE'
}

export interface Phrase {
  armenian: string;
  phonetic: string;
  english: string;
}

export interface PracticeItem {
  id: string;
  phonetic: string;
  english: string;
  pronunciationGuide?: string;
  script?: string;
  timestamp: Date;
}
