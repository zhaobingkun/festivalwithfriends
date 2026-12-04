"use server";

import { errorMessage, formRequestKey, saveApiCookies, submitApi, textField } from "../../../../../lib/action-support";

export type GiftState = {
  sent?: boolean;
  error?: string;
  values?: { message: string; senderName: string; anonymous: boolean; giftType: string };
};

export async function sendGift(_previous: GiftState, data: FormData): Promise<GiftState> {
  const slug = textField(data, "slug");
  const seed = textField(data, "requestSeed");
  const values = {
    message: textField(data, "message"), senderName: textField(data, "senderName"),
    anonymous: data.has("anonymous"), giftType: textField(data, "giftType"),
  };
  if (!/^[a-zA-Z0-9_-]{22}$/.test(slug) || !/^[a-f0-9-]{36}$/.test(seed)) {
    return { values, error: "Reload this page and try again." };
  }

  const payload = {
    slotId: textField(data, "slotId"), anonymous: values.anonymous,
    senderName: values.anonymous ? undefined : values.senderName, message: values.message, giftType: values.giftType,
  };
  try {
    const key = await formRequestKey(seed, payload);
    const result = await submitApi(`/api/v1/calendars/${slug}/gifts`, {
      ...payload, turnstileToken: textField(data, "turnstileToken") || undefined,
    }, key);
    if (!result.ok) return { values, error: await errorMessage(result) };
    await saveApiCookies(result);
    return { sent: true };
  } catch {
    return { values, error: "We could not reach the calendar service. Try sending the same wish again." };
  }
}
