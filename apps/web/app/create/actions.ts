"use server";

import { errorMessage, saveApiCookies, submitApi, textField } from "../../lib/action-support";

export type CreateResult = {
  slug: string;
  shareUrl: string;
  manageUrl: string;
  recoveryUrl?: string;
};

export type CreateState = {
  values?: { festivalId: string; themeId: string; nickname: string; title: string; description: string;
    timezone: string; allowAnonymous: boolean; confirmed: boolean };
  error?: string;
  result?: CreateResult;
};

export async function createCalendar(_previous: CreateState, data: FormData): Promise<CreateState> {
  const input = {
    festivalId: textField(data, "festivalId"), themeId: textField(data, "themeId"),
    nickname: textField(data, "nickname"), title: textField(data, "title"),
    description: textField(data, "description"), timezone: textField(data, "timezone"),
    allowAnonymous: data.has("allowAnonymous"),
  };
  const values = { ...input, confirmed: data.has("confirmed") };
  if (!values.confirmed) return { values, error: "Confirm your time zone before creating a calendar." };
  const seed = textField(data, "requestSeed");
  if (!/^[a-f0-9-]{36}$/.test(seed)) return { values, error: "Reload this page and try again." };

  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([seed, input])));
    const key = Array.from(new Uint8Array(digest), (item) => item.toString(16).padStart(2, "0")).join("");
    const response = await submitApi("/api/v1/calendars", input, key);
    if (!response.ok) return { values, error: await errorMessage(response) };
    const { data: result }: { data: CreateResult } = await response.json();
    await saveApiCookies(response);
    return { result };
  } catch {
    return { values, error: "We could not reach the calendar service. Try submitting the same details again." };
  }
}
