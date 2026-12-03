export async function mutate<T>(path: string, method: "POST" | "PATCH" | "DELETE", body?: object): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => undefined);
  if (!response.ok || !result) throw new Error(result?.error?.message ?? "Please try again.");
  return result.data;
}
