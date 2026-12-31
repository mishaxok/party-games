// npm run content:check      is the content right, and are docs/QUESTIONS*.md made from it? (CI runs it)
// npm run content:questions  makes docs/QUESTIONS*.md again
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWhoContents } from './content.js';
import { questionsFile, questionsText } from './questions.js';

// server/dist/games/who/ -> the root of the repository
const root = fileURLToPath(new URL('../../../../', import.meta.url));

try {
  for (const content of Object.values(loadWhoContents(`${root}content`))) {
    const file = questionsFile(content.lang);
    const text = questionsText(content);
    if (process.argv[2] === 'write') {
      writeFileSync(root + file, text);
      console.log(`${file} is written`);
    } else if (readFileSync(root + file, 'utf8') !== text) {
      throw new Error(`${file} is out of date: run "npm run content:questions" and commit it`);
    } else {
      console.log(`content.${content.lang}.json and ${file} are fine`);
    }
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
