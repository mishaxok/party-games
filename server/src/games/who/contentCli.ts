// npm run content:check      is the content right, and is docs/QUESTIONS.md made from it? (CI runs it)
// npm run content:questions  makes docs/QUESTIONS.md again
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWhoContent } from './content.js';
import { questionsText } from './questions.js';

// server/dist/games/who/ -> the root of the repository
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const questions = `${root}docs/QUESTIONS.md`;

try {
  const text = questionsText(loadWhoContent(`${root}content`));
  if (process.argv[2] === 'write') {
    writeFileSync(questions, text);
    console.log('docs/QUESTIONS.md is written');
  } else if (readFileSync(questions, 'utf8') !== text) {
    throw new Error('docs/QUESTIONS.md is out of date: run "npm run content:questions" and commit it');
  } else {
    console.log('content/who and docs/QUESTIONS.md are fine');
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
