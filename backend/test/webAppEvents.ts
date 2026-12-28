import { expect } from 'vitest';

export function parseOutput(output: GoogleAppsScript.Content.TextOutput): unknown {
  expect(output.getMimeType()).toBe('JSON');
  return JSON.parse(output.getContent()) as unknown;
}

export function makeGetEvent(action?: string): GoogleAppsScript.Events.DoGet {
  return {
    parameter: action === undefined ? {} : { action },
  } as GoogleAppsScript.Events.DoGet;
}

export function makePostEvent(contents: string): GoogleAppsScript.Events.DoPost {
  return {
    postData: { contents },
  } as GoogleAppsScript.Events.DoPost;
}
