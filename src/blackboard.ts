import type { BlackboardEvent } from './types.ts';

export function summarizeBlackboard(events: BlackboardEvent[], limit = 10): string[] {
  return events
    .slice(-limit)
    .map((event) => {
      const who = event.agent ? `${event.agent}: ` : '';
      const task = event.taskId ? `[${event.taskId}] ` : '';
      return `${task}${who}${event.message}`;
    });
}
