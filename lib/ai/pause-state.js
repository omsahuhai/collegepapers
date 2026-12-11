/**
 * Global pause gate for live Gemini AI calls and automatic extraction enqueueing.
 * Existing Phase 7/8 AI code, database schemas, and endpoints are preserved intact.
 * Set AI_PROCESSING_ENABLED=true in the environment when ready to resume live AI calls.
 */
export const AI_PAUSED_MESSAGE =
  'AI processing is currently paused. Existing code and data are preserved for future work.';

export function isAiPaused() {
  return process.env.AI_PROCESSING_ENABLED !== 'true';
}
