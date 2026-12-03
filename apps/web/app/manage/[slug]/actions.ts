"use server";

import { errorMessage, saveApiCookies, submitApi, textField } from "../../../lib/action-support";

export type RotationState = { error?: string; recoveryUrl?: string };

export async function rotateRecoveryLink(_previous: RotationState, data: FormData): Promise<RotationState> {
  const slug = textField(data, "slug");
  try {
    const response = await submitApi("/api/v1/auth/rotate", { slug });
    if (!response.ok) return { error: await errorMessage(response) };
    const { data: { recoveryUrl } }: { data: { recoveryUrl: string } } = await response.json();
    await saveApiCookies(response);
    return { recoveryUrl };
  } catch {
    return { error: "Your new link could not be retrieved." };
  }
}
