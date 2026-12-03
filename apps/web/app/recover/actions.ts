"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { errorMessage, saveApiCookies, submitApi, textField } from "../../lib/action-support";

export async function recoverCalendar(_previous: { error?: string }, data: FormData): Promise<{ error?: string }> {
  let slug = "";
  try {
    const link = new URL(textField(data, "recoveryLink"));
    const origin = (await headers()).get("x-festival-origin");
    const fragment = new URLSearchParams(link.hash.slice(1));
    slug = fragment.get("slug") ?? "";
    const token = fragment.get("token") ?? "";
    if (link.origin !== origin || link.pathname !== "/recover" ||
      !/^[a-zA-Z0-9_-]{22}$/.test(slug) || !/^[a-zA-Z0-9_-]{43}$/.test(token)) {
      return { error: "Paste the complete recovery link for this site." };
    }
    const response = await submitApi("/api/v1/auth/recover", { slug, token });
    if (!response.ok) return { error: await errorMessage(response) };
    await saveApiCookies(response);
  } catch {
    return { error: "Check that you pasted the complete recovery link and try again." };
  }
  redirect(`/manage/${slug}`);
}
