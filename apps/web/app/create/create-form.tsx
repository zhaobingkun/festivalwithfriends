"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarBoard } from "../../components/calendar-board";
import { ShareTools } from "../../components/share-tools";
import { TurnstileChallenge } from "../../components/turnstile-challenge";
import { CopyField } from "../../components/copy-field";
import { formatDate, sampleSlots, type Festival, type Theme, type Verification } from "../../lib/catalog";
import { createCalendar, type CreateState } from "./actions";

type Choice = Festival & { allowedThemeKeys: string[] };
type Props = { festivals: Choice[]; themes: Theme[]; festivalId: string; themeId: string; requestSeed: string; fromGift: boolean; verification?: Verification | null };

const initialState: CreateState = {};
const zonesFallback = ["UTC", "America/Los_Angeles", "America/Chicago", "America/New_York", "Europe/London",
  "Europe/Paris", "Asia/Kolkata", "Asia/Shanghai", "Asia/Tokyo", "Australia/Sydney"];

function checkText(input: HTMLInputElement | HTMLTextAreaElement, limit: number, label: string) {
  const tooLong = Array.from(input.value.trim()).length > limit;
  input.setCustomValidity(tooLong ? `${label} must be ${limit} characters or fewer.` : "");
}

export function CreateForm(props: Props) {
  const [state, action, pending] = useActionState(createCalendar, initialState, "/create");
  const start = state.values;
  const [festivalId, setFestival] = useState(start?.festivalId ?? props.festivalId);
  const [selectedTheme, setTheme] = useState(start?.themeId ?? props.themeId);
  const [nickname, setNickname] = useState(start?.nickname ?? "");
  const [title, setTitle] = useState(start?.title ?? "");
  const [description, setDescription] = useState(start?.description ?? "");
  const [anonymous, setAnonymous] = useState(start?.allowAnonymous ?? true);
  const [timezone, setTimezone] = useState(start?.timezone ?? "");
  const [confirmed, setConfirmed] = useState(start?.confirmed ?? false);
  const [verificationToken, setVerificationToken] = useState("");
  const [zones, setZones] = useState(zonesFallback);
  const formElement = useRef<HTMLFormElement>(null);
  const completed = useRef<HTMLHeadingElement>(null);
  const error = useRef<HTMLParagraphElement>(null);
  const seed = useRef(props.requestSeed);

  useEffect(() => {
    if (!formElement.current) return;
    // A server-rendered form can receive input before React hydrates it.
    const fields = new FormData(formElement.current);
    const festival = fields.get("festivalId")?.toString();
    const theme = fields.get("themeId")?.toString();
    if (festival) setFestival(festival);
    if (theme) setTheme(theme);
    setNickname(fields.get("nickname")?.toString() ?? "");
    setTitle(fields.get("title")?.toString() ?? "");
    setDescription(fields.get("description")?.toString() ?? "");
    setAnonymous(fields.has("allowAnonymous"));
    setConfirmed(fields.has("confirmed"));
    setTimezone(fields.get("timezone")?.toString() || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    if (typeof Intl.supportedValuesOf === "function") {
      setZones(["UTC", ...Intl.supportedValuesOf("timeZone")]);
    }
  }, []);
  useEffect(() => {
    if (state.result) completed.current?.focus();
    if (state.error) error.current?.focus();
  }, [state]);

  const festival = props.festivals.find((choice) => choice.id === festivalId) ?? props.festivals[0];
  const themes = props.themes.filter((theme) => festival.allowedThemeKeys.includes(theme.id));
  const theme = themes.find((choice) => choice.id === selectedTheme) ??
    themes.find((choice) => choice.id === festival.defaultThemeId) ?? themes[0];

  if (state.result) {
    const saved = state.result;
    return <section className="success-panel">
      <span className="success-mark" aria-hidden="true">✦</span>
      <h1 ref={completed} tabIndex={-1}>Your calendar is ready</h1>
      <p>Send the public link to friends so they can choose a day for a wish.</p>
      <ShareTools slug={saved.slug} url={saved.shareUrl} />
      <div className="hero-actions">
        <a className="button button-primary" href={`/c/${saved.slug}`}>Open calendar <span aria-hidden="true">↗</span></a>
        <a className="button button-secondary" href={`/manage/${saved.slug}`}>Manage calendar</a>
      </div>
      {saved.recoveryUrl && <details className="recovery-note" open>
        <summary>Save your private recovery link</summary>
        <p>Keep this link somewhere safe. It gives you access to your calendar if you switch devices or lose your session.</p>
        <CopyField label="Private recovery link" value={saved.recoveryUrl} />
      </details>}
    </section>;
  }

  function validateBeforeSubmit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    for (const [name, limit, label] of [
      ["nickname", 40, "Your name"], ["title", 80, "Calendar title"], ["description", 200, "Private note"],
    ] as const) {
      const field = form.elements.namedItem(name);
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) checkText(field, limit, label);
    }
    if (!form.reportValidity()) event.preventDefault();
  }

  return <>
    <div className="interior-heading">
      <h1>Create your calendar</h1>
      <p>Give friends a calendar to fill with little surprises.</p>
    </div>
    <div className="create-layout">
    <form ref={formElement} action={action} onSubmit={validateBeforeSubmit} className="create-panel" aria-label="Calendar setup">
      <input type="hidden" name="requestSeed" value={seed.current} />
      {props.fromGift && <input type="hidden" name="source" value="gift" />}
      <fieldset disabled={pending} className="form-fields">
        <legend className="sr-only">Calendar details</legend>
        {props.festivals.length > 1 ? <div className="field">
          <label htmlFor="festival">Festival</label>
          <select id="festival" name="festivalId" value={festival.id} onChange={(event) => setFestival(event.target.value)}>
            {props.festivals.map((item) => <option key={item.id} value={item.id}>{item.name} {item.year}</option>)}
          </select>
        </div> : <input type="hidden" name="festivalId" value={festival.id} />}
        <div className="field">
          <label htmlFor="nickname">Your name <span>Required</span></label>
          <input id="nickname" name="nickname" autoComplete="nickname" enterKeyHint="next" required
            value={nickname} onChange={(event) => { event.target.setCustomValidity(""); setNickname(event.target.value); }}
            onBlur={(event) => checkText(event.target, 40, "Your name")} placeholder="e.g. Alex" />
        </div>
        <div className="field">
          <label htmlFor="calendar-title">Calendar title <span>Optional</span></label>
          <input id="calendar-title" name="title" enterKeyHint="next" value={title}
            onChange={(event) => { event.target.setCustomValidity(""); setTitle(event.target.value); }}
            onBlur={(event) => checkText(event.target, 80, "Calendar title")} placeholder="e.g. The midnight club" />
        </div>
        <div className="field">
          <label htmlFor="description">Private note <span>Optional</span></label>
          <textarea id="description" name="description" value={description} rows={2} aria-describedby="private-note-help"
            onChange={(event) => { event.target.setCustomValidity(""); setDescription(event.target.value); }}
            onBlur={(event) => checkText(event.target, 200, "Private note")} />
          <p className="field-help" id="private-note-help">Visible to you on your management page.</p>
        </div>
        <fieldset className="theme-choice">
          <legend>Calendar theme</legend>
          {themes.length ? <div className="theme-options">
            {themes.map((item) => <label key={item.id} className="theme-option">
              <input type="radio" name="themeId" value={item.id} required checked={theme?.id === item.id}
                onChange={() => setTheme(item.id)} />
              <span className="choice-color" aria-hidden="true" style={{ backgroundColor: item.colors.accent }} />
              <span>{item.name}</span>
            </label>)}
          </div> : <p>There are no available themes for this festival.</p>}
        </fieldset>
        <div className="field">
          <label htmlFor="timezone">Time zone <span>Required</span></label>
          <input id="timezone" name="timezone" value={timezone} list="time-zones" required spellCheck={false}
            autoComplete="off" autoCapitalize="none" aria-describedby="timezone-help"
            onChange={(event) => { setTimezone(event.target.value); setConfirmed(false); }} />
          <datalist id="time-zones">{zones.map((zone) => <option key={zone} value={zone} />)}</datalist>
          <p id="timezone-help" className="field-help">Wishes unlock at midnight in this time zone.</p>
        </div>
        <label className="check-row">
          <input name="confirmed" type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          <span>I confirm this time zone</span>
        </label>
        <label className="check-row">
          <input name="allowAnonymous" type="checkbox" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} />
          <span>Let friends send anonymous wishes</span>
        </label>
      </fieldset>
      {props.verification && <>
        <input type="hidden" name="turnstileToken" value={verificationToken} />
        <TurnstileChallenge config={props.verification} action="create" refresh={state} onToken={setVerificationToken} />
      </>}
      {state.error && <p ref={error} className="form-error" tabIndex={-1} role="alert">{state.error}</p>}
      <button className="button button-primary" type="submit" disabled={pending || !theme || Boolean(props.verification && !verificationToken)}>
        {pending ? "Creating your calendar…" : "Create my calendar"}
      </button>
      <p className="sr-only" role="status">{pending ? "Creating your calendar." : ""}</p>
    </form>
    <aside className="create-preview" aria-label="Calendar preview">
      <CalendarBoard title={title.trim() || nickname.trim() || `${festival.name} ${festival.year}`}
        subtitle="Public preview" slots={sampleSlots(festival.startDate, festival.endDate)} theme={theme} />
      <p>{formatDate(festival.startDate)} – {formatDate(festival.endDate)}. Friends will see your name, title, theme and calendar days.</p>
    </aside>
    </div>
  </>;
}
