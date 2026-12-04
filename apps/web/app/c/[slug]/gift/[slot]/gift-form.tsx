"use client";

import Image from "next/image";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { TurnstileChallenge } from "../../../../../components/turnstile-challenge";
import type { GiftOptions } from "../../../../../lib/catalog";
import { sendGift, type GiftState } from "./actions";

type Props = {
  slug: string;
  slotId: string;
  date: string;
  nickname: string;
  requestSeed: string;
  options: GiftOptions;
  unavailable?: string;
  templates: { label: string; text: string }[];
};

const initialState: GiftState = {};

export function GiftForm({ slug, slotId, date, nickname, requestSeed, options, unavailable, templates }: Props) {
  const [state, action, pending] = useActionState(sendGift, initialState, `/c/${slug}/gift/${slotId}`);
  const [verificationToken, setVerificationToken] = useState("");
  const [message, setMessage] = useState(state.values?.message ?? "");
  const [sender, setSender] = useState(state.values?.senderName ?? "");
  const [anonymous, setAnonymous] = useState(state.values?.anonymous ?? false);
  const [wrapping, setWrapping] = useState(state.values?.giftType ?? options.items[0]?.key);
  const sendAnonymously = options.allowAnonymous && anonymous;
  const selectedWrapping = options.items.some(({ key }) => key === wrapping) ? wrapping : options.items[0]?.key;
  const seed = useRef(requestSeed);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const errorBox = useRef<HTMLParagraphElement>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (state.sent) resultHeading.current?.focus();
    if (state.error) errorBox.current?.focus();
  }, [state]);

  if (state.sent) return <section className="success-panel gift-confirmation">
    <span className="success-mark" aria-hidden="true">✦</span>
    <h1 ref={resultHeading} tabIndex={-1}>Your wish was delivered</h1>
    <p>{nickname} can open it when this calendar day is ready.</p>
    <div className="hero-actions">
      <a className="button button-primary" href="/create?from=gift">Create your own calendar <span aria-hidden="true">↗</span></a>
      <a className="text-link" href={`/c/${slug}`}>Back to calendar</a>
    </div>
  </section>;

  if (unavailable) return <>
    <div className="interior-heading">
      <h1>This day is unavailable</h1>
      <p>{unavailable}</p>
    </div>
    <a className="button button-secondary" href={`/c/${slug}`}>Back to calendar</a>
  </>;

  function validate(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    for (const [field, limit] of [["message", options.maxMessageLength], ["senderName", 40]] as const) {
      const input = form.elements.namedItem(field);
      if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) || input.disabled) continue;
      input.setCustomValidity(Array.from(input.value.trim()).length > limit ? `Use ${limit} characters or fewer.` : "");
    }
    if (!form.reportValidity()) event.preventDefault();
  }

  return <>
    <div className="interior-heading">
      <a className="text-link" href={`/c/${slug}`}>← Back to calendar</a>
      <h1>Send a wish</h1>
      <p>{date} on {nickname}&apos;s calendar</p>
    </div>
    <form action={action} onSubmit={validate} aria-label="Send a wish">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="slotId" value={slotId} />
      <input type="hidden" name="requestSeed" value={seed.current} />
      <fieldset className="gift-compose" disabled={pending}>
        <legend className="sr-only">Wish details</legend>
        <div className="create-panel">
          <div className="field">
            <label htmlFor="wish-message">Your wish</label>
            <textarea id="wish-message" ref={messageField} required name="message" rows={6} aria-describedby="wish-limit"
              value={message} onChange={(event) => { event.target.setCustomValidity(""); setMessage(event.target.value); }} />
            <p className="field-help" id="wish-limit">{Array.from(message).length} / {options.maxMessageLength} characters</p>
          </div>
          {templates.length > 0 && <details className="wish-prompts">
            <summary>Get a writing prompt</summary>
            {templates.map((template) => <button key={template.label} className="text-link" type="button" onClick={() => {
              setMessage(template.text);
              messageField.current?.setCustomValidity("");
              messageField.current?.focus();
            }}>{template.label}</button>)}
          </details>}
          {options.allowAnonymous && <label className="check-row">
            <input name="anonymous" type="checkbox" checked={sendAnonymously} onChange={(event) => setAnonymous(event.target.checked)} />
            <span>Send anonymously</span>
          </label>}
          {!sendAnonymously && <div className="field">
            <label htmlFor="sender-name">Your name</label>
            <input id="sender-name" name="senderName" autoComplete="nickname" value={sender} required
              onChange={(event) => { event.target.setCustomValidity(""); setSender(event.target.value); }} />
          </div>}
        </div>
        <fieldset className="theme-choice wrapping-options">
          <legend>Gift wrapping</legend>
          <div className="gift-choice-grid">
            {options.items.map(({ key, artwork }) => <label className="gift-choice" key={key}>
              <input type="radio" name="giftType" required value={key} checked={selectedWrapping === key} onChange={() => setWrapping(key)} />
              {artwork && <Image src={artwork.image} width={74} height={74} alt="" />}
              <span>{artwork?.name ?? key.replaceAll("-", " ")}</span>
            </label>)}
          </div>
        </fieldset>
        <div className="gift-submit">
          {options.verification && <>
            <input type="hidden" name="turnstileToken" value={verificationToken} />
            <TurnstileChallenge config={options.verification} action="gift" refresh={state} onToken={setVerificationToken} />
          </>}
          <p className="field-help">Only the calendar owner will see your wish after it unlocks.</p>
          {state.error && <p ref={errorBox} role="alert" tabIndex={-1} className="form-error">{state.error}</p>}
          <button className="button button-primary" type="submit" disabled={pending || !selectedWrapping || Boolean(options.verification && !verificationToken)}>
            {pending ? "Sending your wish…" : "Send wish"}
          </button>
          <p className="sr-only" role="status">{pending ? "Sending your wish." : ""}</p>
        </div>
      </fieldset>
    </form>
  </>;
}
