import type { Quiz, UserAnswer } from '../types';

export interface ActiveQuizSession {
  quiz: Quiz;
  userAnswers: UserAnswer[];
  currentQuestionIndex: number;
  timeLeft: number;
  studentName: string;
  originalFileName: string;
  timestamp: number;
}

const ACTIVE_SESSION_KEY = 'active_quiz_in_progress_session';
const MAX_SESSION_AGE_MS = 12 * 60 * 60 * 1000; // 12 hours
const SAVE_DEBOUNCE_MS = 600;

let cachedSession: ActiveQuizSession | null = null;
let pendingWriteTimer: ReturnType<typeof setTimeout> | null = null;
let hasPendingWrite = false;

function persistSessionToStorage(session: ActiveQuizSession): void {
  try {
    localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session));
  } catch (err) {
    console.warn('Failed to save active quiz session to localStorage:', err);
  }
}

export function flushActiveSessionWrite(): void {
  if (pendingWriteTimer !== null) {
    clearTimeout(pendingWriteTimer);
    pendingWriteTimer = null;
  }
  if (hasPendingWrite && cachedSession) {
    hasPendingWrite = false;
    persistSessionToStorage(cachedSession);
  }
}

export function saveActiveSession(session: Omit<ActiveQuizSession, 'timestamp'>): void {
  if (pendingWriteTimer !== null) {
    clearTimeout(pendingWriteTimer);
    pendingWriteTimer = null;
  }
  hasPendingWrite = false;
  const payload: ActiveQuizSession = {
    ...session,
    timestamp: Date.now(),
  };
  cachedSession = payload;
  persistSessionToStorage(payload);
}

export function getActiveSession(): ActiveQuizSession | null {
  try {
    if (cachedSession) {
      if (
        !cachedSession.quiz ||
        !cachedSession.quiz.questions ||
        cachedSession.quiz.questions.length === 0 ||
        Date.now() - cachedSession.timestamp > MAX_SESSION_AGE_MS
      ) {
        clearActiveSession();
        return null;
      }
      return cachedSession;
    }

    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const session: ActiveQuizSession = JSON.parse(raw);

    // Check if session is expired
    if (!session || !session.quiz || !session.quiz.questions || session.quiz.questions.length === 0) {
      clearActiveSession();
      return null;
    }

    if (Date.now() - session.timestamp > MAX_SESSION_AGE_MS) {
      clearActiveSession();
      return null;
    }

    cachedSession = session;
    return session;
  } catch (err) {
    console.warn('Failed to read active quiz session:', err);
    return null;
  }
}

export function updateActiveProgress(userAnswers: UserAnswer[], currentQuestionIndex: number, timeLeft: number): void {
  try {
    const existing = cachedSession || getActiveSession();
    if (!existing) return;

    cachedSession = {
      ...existing,
      userAnswers,
      currentQuestionIndex,
      timeLeft,
      timestamp: Date.now(),
    };
    hasPendingWrite = true;

    if (pendingWriteTimer !== null) {
      clearTimeout(pendingWriteTimer);
    }
    pendingWriteTimer = setTimeout(() => {
      pendingWriteTimer = null;
      if (hasPendingWrite && cachedSession) {
        hasPendingWrite = false;
        persistSessionToStorage(cachedSession);
      }
    }, SAVE_DEBOUNCE_MS);
  } catch (err) {
    console.warn('Failed to update active quiz progress:', err);
  }
}

export function clearActiveSession(): void {
  if (pendingWriteTimer !== null) {
    clearTimeout(pendingWriteTimer);
    pendingWriteTimer = null;
  }
  hasPendingWrite = false;
  cachedSession = null;
  try {
    localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch (err) {
    console.warn('Failed to clear active quiz session:', err);
  }
}
