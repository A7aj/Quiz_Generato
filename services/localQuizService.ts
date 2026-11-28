import type { Quiz } from '../types';

const QUIZZES_KEY = 'savedQuizzes';
const RESULTS_KEY = 'quizResults';

export function getSavedQuizzes(): Quiz[] {
  try {
    const quizzesJson = localStorage.getItem(QUIZZES_KEY);
    return quizzesJson ? JSON.parse(quizzesJson) : [];
  } catch (error) {
    console.error("Failed to parse quizzes from localStorage", error);
    return [];
  }
}

export function saveQuiz(quiz: Quiz): string {
  const quizzes = getSavedQuizzes();
  const quizId = `QUIZ_${new Date().getTime()}`;
  const quizToSave: Quiz = {
    ...quiz,
    id: quizId,
  };
  quizzes.push(quizToSave);
  localStorage.setItem(QUIZZES_KEY, JSON.stringify(quizzes));
  return quizId;
}

export function saveResult(studentName: string, score: number, totalQuestions: number, fileName: string): void {
  const results = (() => {
    try {
      const resultsJson = localStorage.getItem(RESULTS_KEY);
      return resultsJson ? JSON.parse(resultsJson) : [];
    } catch {
      return [];
    }
  })();
  
  const newResult = {
    date: new Date().toISOString(),
    studentName,
    score,
    totalQuestions,
    percentage: Math.round((score / totalQuestions) * 100),
    fileName,
  };

  results.push(newResult);
  localStorage.setItem(RESULTS_KEY, JSON.stringify(results));
}
