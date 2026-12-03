"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ConfirmDelete } from "../../../components/confirm-delete";
import type { OwnerCalendar } from "../../../lib/catalog";
import { mutate } from "../../../lib/client-api";

export function OwnerEditor({ calendar, themes }: Pick<OwnerCalendar, "calendar" | "themes">) {
  const router = useRouter();
  const [status, setStatus] = useState(calendar.status);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const path = `/calendars/${calendar.slug}`;

  async function save(fields: object, success: string) {
    setPending(true);
    setError("");
    setFeedback("");
    try {
      const { calendar: updated } = await mutate<{ calendar: OwnerCalendar["calendar"] }>(path, "PATCH", fields);
      setStatus(updated.status);
      setFeedback(success);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Changes could not be saved.");
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const themeId = form.get("themeId");
    void save({
      nickname: form.get("nickname"), title: form.get("title"), description: form.get("description"),
      allowAnonymous: form.get("allowAnonymous") === "on", ...(themeId && { themeId }),
    }, "Your calendar details were saved.");
  }

  return <section className="create-panel owner-settings" aria-labelledby="settings-title">
    <h2 id="settings-title">Calendar settings</h2>
    <form method="post" onSubmit={submit}>
      <fieldset className="form-fields" disabled={pending}>
        <legend className="sr-only">Edit calendar details</legend>
        <div className="field"><label htmlFor="owner-nickname">Your display name</label>
          <input id="owner-nickname" name="nickname" required maxLength={40} autoComplete="nickname" defaultValue={calendar.nickname} /></div>
        <div className="field"><label htmlFor="owner-title">Calendar title</label>
          <input id="owner-title" name="title" required maxLength={80} defaultValue={calendar.title} /></div>
        <div className="field"><label htmlFor="owner-description">Private description</label>
          <textarea id="owner-description" name="description" rows={3} maxLength={200} defaultValue={calendar.description} /></div>
        {themes.length > 0 && <div className="field"><label htmlFor="owner-theme">Theme</label>
          <select id="owner-theme" name="themeId" defaultValue={calendar.theme?.id}>{themes.map((theme) =>
            <option key={theme.id} value={theme.id}>{theme.name}</option>
          )}</select></div>}
        <label className="check-row"><input type="checkbox" name="allowAnonymous" defaultChecked={calendar.allowAnonymous} />Allow anonymous wishes</label>
        <button className="button button-primary" type="submit" disabled={pending}>Save calendar settings</button>
      </fieldset>
    </form>
    <div className="owner-controls">
      <p>{status === "paused" ? "New wishes are paused." : calendar.closed ? "The celebration has ended." : "Your calendar is accepting wishes."}</p>
      {!calendar.closed && <button className="button button-secondary" type="button" disabled={pending}
        onClick={() => status === "paused" ? void save({ status: "active" }, "Wishes resumed.") : void save({ status: "paused" }, "Wishes paused.")}>
        {status === "paused" ? "Resume wishes" : "Pause wishes"}
      </button>}
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {feedback && <p role="status">{feedback}</p>}
    <ConfirmDelete title="Delete this calendar?" description="The calendar and all its wishes will be permanently deleted. The public link will stop working."
      label="Delete calendar" disabled={pending} onDelete={async () => {
        await mutate(path, "DELETE");
        router.replace("/");
        router.refresh();
      }} />
  </section>;
}
