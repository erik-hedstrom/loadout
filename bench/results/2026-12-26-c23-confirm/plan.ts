/** C23: who writes the requests, and how many of which kind. */
export const MODEL = 'gpt-6.2-sol', EFFORT = 'medium';
/** The categories, glosses and counts of bench/seeds.ts (C1). */
export const CATEGORIES: [string, number, string][] = [
  ['web', 24, 'Creating and improving websites and browser-based experiences.'],
  ['backend', 19, 'Building server-side behavior, storing information and handling requests.'],
  ['integrations', 19, 'Connecting systems and moving information between them.'],
  ['documents', 29, 'Creating, editing, converting and understanding documents.'],
  ['business', 29, 'Planning work, understanding markets and making organizational decisions.'],
  ['data', 19, 'Cleaning, analyzing and presenting collections of information.'],
  ['ml', 14, 'Training, evaluating and applying models that learn from examples.'],
  ['science', 10, 'Understanding research, planning experiments and explaining natural phenomena.'],
  ['devops', 19, 'Deploying, operating and maintaining software environments.'],
  ['security', 14, 'Protecting systems and information and assessing risks.'],
  ['debug', 14, 'Finding and fixing unexpected behavior and failures.'],
  ['everyday', 33, 'Getting practical help with ordinary daily situations and decisions.'],
  ['media', 14, 'Creating, editing and understanding visual and audio material.'],
  ['writing', 14, 'Drafting, revising and adapting written communication.'],
  ['productivity', 10, 'Organizing time, priorities and recurring work.'],
  ['apps', 10, 'Creating and improving applications for personal or shared use.'],
  ['questions', 9, 'Asking for explanations, comparisons and answers to general questions.'],
];
/** The themes of E25's everyday requests (2026-12-24-e25-evaluation/everyday.ts), 10 each. */
export const THEMES: [string, string][] = [
  ['git', 'git and pull requests'], ['edits', 'small code edits and renames'], ['runs', 'running and reading tests, builds and logs'],
  ['explain', 'explaining or finding things in this codebase'], ['fixes', 'small bug fixes with a visible error'], ['chat', 'quick questions, notes and chat with the assistant'],
];
export const spares = (count: number) => count + Math.max(3, Math.ceil(count * 0.15));
