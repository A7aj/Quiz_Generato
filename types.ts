
export enum QuestionType {
  Automatic = 'automatic', // New Automatic Type
  TrueFalse = 'true-false',
  Definition = 'definition',
  Term = 'term',
  MultipleChoice = 'multiple-choice',
  Essay = 'essay',
}

export const questionTypeLabels: { [key in QuestionType]: string } = {
  [QuestionType.Automatic]: 'تلقائي',
  [QuestionType.TrueFalse]: 'صح أو خطأ',
  [QuestionType.Definition]: 'عرّف',
  [QuestionType.Term]: 'المصطلح العلمي',
  [QuestionType.MultipleChoice]: 'اختر الإجابة',
  [QuestionType.Essay]: 'مقالية',
};

export interface Question {
  question: string;
  type: QuestionType;
  options?: string[];
  answer: string;
  correction?: string; // Short scientific correction when True/False answer is False
  answerCount?: number; // Number of input fields required (for fill-in-blanks or lists)
  sourcePage?: string; // Page number reference for the answer
  hasDiagram?: boolean; // Indicates if question is tied to an illustration or diagram
  image?: string; // Base64 image data URL for questions that require viewing a diagram/image
}

export interface Quiz {
  id?: string;
  fileName?: string;
  questions: Question[];
  durationMinutes: number;
}

export interface QuizConfig {
  fileName: string;
  documentContent: string;
  startPage: number;
  endPage: number;
  questionTypes: QuestionType[];
  numQuestions: number;
  durationMinutes: number;
  studentName: string;
  isMathMode: boolean;
  pageImagesMap?: Record<number, string>; // Maps page/slide numbers to image data URLs
  language?: 'auto' | 'ar' | 'en';
  excludeQuestions?: string[];
}

export interface UserAnswer {
  question: string;
  answer: string;
  isCorrect?: boolean;
}

export interface UserInfo {
  name?: string | null;
  email?: string | null;
  picture?: string | null;
}

// Summary Types
export interface SummaryTopic {
  summary: string;
  explanation?: string;
  example?: string;
}

export interface LessonSummary {
  lessonTitle: string;
  topics: SummaryTopic[];
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export interface BookItem {
  filename: string;
  title: string;
  size: number;
  url: string;
  grade: string;
}

export interface GradeBooks {
  grade: string;
  gradeTitle: string;
  books: BookItem[];
}

declare module 'mammoth' {
  const mammoth: {
    extractRawText: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string; messages: any[] }>;
    convertToHtml: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string; messages: any[] }>;
    [key: string]: any;
  };
  export default mammoth;
}
