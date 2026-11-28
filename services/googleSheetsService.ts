import type { Quiz } from '../types';

// Fix: Declare gapi and google as global variables to resolve TypeScript errors.
declare const gapi: any;
declare const google: any;

// These should be configured in your environment
const API_KEY = process.env.API_KEY;
const CLIENT_ID = process.env.CLIENT_ID;

const SPREADSHEET_ID = '1TME4hXL2rFvzVnCoHDtdJ8iLNLPPQzhVrTMamtT2pfc';
const SCOPES = 'https://www.googleapis.com/auth/spreadsheets';

// Fix: Use 'any' type for tokenClient as 'google' namespace is not available at compile time.
let tokenClient: any;

// Fix: Use 'any' type for tokenResponse as 'google' namespace is not available at compile time.
export function initClient(callback: (tokenResponse: any) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    // This is a global function loaded from the GAPI script.
    // @ts-ignore
    gapi.load('client', async () => {
      try {
        await gapi.client.init({
          apiKey: API_KEY,
          discoveryDocs: ['https://sheets.googleapis.com/$discovery/rest?version=v4'],
        });

        tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: CLIENT_ID!,
          scope: SCOPES,
          callback: callback,
        });
        
        resolve();

      } catch (error) {
        reject(error);
      }
    });
  });
}

export function requestAccessToken() {
    tokenClient.requestAccessToken();
}


export async function getSavedQuizzes(): Promise<Quiz[]> {
  try {
    const response = await gapi.client.sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: 'Quizzes!A:D',
    });
    
    const values = response.result.values || [];
    // Skip header row if it exists
    const dataRows = values.length > 0 && values[0][0]?.toLowerCase() === 'id' ? values.slice(1) : values;

    return dataRows.map((row: any[]) => {
      try {
        return {
          id: row[0],
          fileName: row[1],
          questions: JSON.parse(row[2]),
          durationMinutes: parseInt(row[3], 10),
        };
      } catch (e) {
        console.error("Failed to parse quiz row:", row, e);
        return null;
      }
    }).filter((q): q is Quiz => q !== null);

  } catch (err: any) {
    if (err.status === 401 || err.status === 403) {
      requestAccessToken();
    }
    console.error('Error getting quizzes from sheets:', err);
    throw err;
  }
}

export async function saveQuiz(quiz: Quiz, originalFileName: string): Promise<string> {
  const quizId = `QUIZ_${new Date().getTime()}`;
  const values = [
    quizId,
    originalFileName,
    JSON.stringify(quiz.questions),
    quiz.durationMinutes.toString()
  ];

  try {
    await gapi.client.sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: 'Quizzes!A:D',
      valueInputOption: 'USER_ENTERED',
      resource: {
        values: [values],
      },
    });
    return quizId;
  } catch (err: any) {
    if (err.status === 401 || err.status === 403) {
      requestAccessToken();
    }
    console.error('Error saving quiz to sheets:', err);
    throw err;
  }
}

export async function saveResult(studentName: string, score: number, totalQuestions: number, fileName: string): Promise<void> {
  const percentage = Math.round((score / totalQuestions) * 100);
  const values = [
    new Date().toISOString(),
    studentName,
    score.toString(),
    totalQuestions.toString(),
    percentage.toString(),
    fileName
  ];

  try {
    await gapi.client.sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: 'Results!A:F',
      valueInputOption: 'USER_ENTERED',
      resource: {
        values: [values],
      },
    });
  } catch (err: any) {
    if (err.status === 401 || err.status === 403) {
      requestAccessToken();
    }
    console.error('Error saving result to sheets:', err);
    throw err;
  }
}
