#!/usr/bin/env node
import { readFileSync } from 'node:fs';

async function main(argv: string[]): Promise<void> {
  const promptFile = parsePromptFile(argv);
  if (!promptFile) throw new Error('Usage: kimi-api-runner --prompt-file <path>');

  const prompt = readFileSync(promptFile, 'utf8');
  const apiKey = process.env.KIMI_CODE_API_KEY;
  const model = process.env.KIMI_CODE_MODEL ?? 'kimi-for-coding';
  const baseUrl = process.env.KIMI_CODE_BASE_URL;
  const protocol = process.env.KIMI_CODE_PROTOCOL ?? 'openai';

  if (!apiKey) {
    throw new Error('KIMI_CODE_API_KEY is required. Configure the agent apiKeyEnv to point at your Kimi Code API key.');
  }
  if (!baseUrl) {
    throw new Error('KIMI_CODE_BASE_URL is required. Store API locations in .env and reference them with baseUrlEnv.');
  }

  const response = protocol === 'anthropic'
    ? await callAnthropicCompatible({ baseUrl, apiKey, model, prompt })
    : await callOpenAiCompatible({ baseUrl, apiKey, model, prompt });
  console.log(response);
}

async function callOpenAiCompatible(input: {
  baseUrl: string;
  apiKey: string;
  model: string;
  prompt: string;
}): Promise<string> {
  const endpoint = `${input.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: input.model,
      messages: [{ role: 'user', content: input.prompt }]
    })
  });
  const json = await parseJsonResponse(response);
  return json.choices?.[0]?.message?.content ?? JSON.stringify(json, null, 2);
}

async function callAnthropicCompatible(input: {
  baseUrl: string;
  apiKey: string;
  model: string;
  prompt: string;
}): Promise<string> {
  const endpoint = `${input.baseUrl.replace(/\/$/, '')}/messages`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'x-api-key': input.apiKey,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: input.model,
      max_tokens: 4096,
      messages: [{ role: 'user', content: input.prompt }]
    })
  });
  const json = await parseJsonResponse(response);
  return json.content?.map((part: any) => part.text ?? '').join('') || JSON.stringify(json, null, 2);
}

async function parseJsonResponse(response: Response): Promise<any> {
  const text = await response.text();
  let json: any;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!response.ok) {
    throw new Error(`Kimi Code API request failed (${response.status}): ${JSON.stringify(json)}`);
  }
  return json;
}

function parsePromptFile(argv: string[]): string | undefined {
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--prompt-file') return argv[index + 1];
  }
  return undefined;
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
