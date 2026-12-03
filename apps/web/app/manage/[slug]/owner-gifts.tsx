"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConfirmDelete } from "../../../components/confirm-delete";
import { ReportForm } from "../../../components/report-form";
import { formatDate, type OpenedGift, type OwnerSlot } from "../../../lib/catalog";
import { mutate } from "../../../lib/client-api";

const stateLabels: Record<OwnerSlot["state"], string> = {
  empty: "No wish yet", locked: "Locked", available: "Ready to open", opened: "Opened", hidden: "Hidden by moderation",
};
const effects: Record<string, string> = { fireworks: "✷", confetti: "✦", sparkles: "✧", hearts: "♡", snow: "❄" };

export function OwnerGifts({ slug, slots }: { slug: string; slots: OwnerSlot[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [reading, setReading] = useState<{ gift: OpenedGift; date: string }>();
  const [effect, setEffect] = useState("");
  const [pendingSlot, setPendingSlot] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (reading && !dialog.current?.open) dialog.current?.showModal();
  }, [reading]);

  useEffect(() => {
    if (!effect) return;
    const timer = window.setTimeout(() => setEffect(""), 1100);
    return () => window.clearTimeout(timer);
  }, [effect]);

  function slotPath(id: string) {
    return `/calendars/${slug}/slots/${id}`;
  }

  async function open(slot: OwnerSlot) {
    setPendingSlot(slot.id);
    setError("");
    setFeedback("");
    try {
      const gift = await mutate<OpenedGift>(`${slotPath(slot.id)}/open`, "POST");
      const animation = gift.artwork?.animationKey;
      if (gift.firstOpen && animation && Object.hasOwn(effects, animation) &&
          window.matchMedia("(prefers-reduced-motion: no-preference)").matches) setEffect(animation);
      setReading({ gift, date: formatDate(slot.localDate) });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The wish could not be opened.");
    } finally {
      setPendingSlot("");
    }
  }

  return <section className="create-panel owner-wishes" aria-labelledby="wishes-title">
    <h2 id="wishes-title">Calendar wishes</h2>
    <p>Wishes unlock at midnight according to your calendar’s schedule and time zone.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {feedback && <p role="status">{feedback}</p>}
    <ol className="owner-slot-list">
      {slots.map((slot) => {
        const date = formatDate(slot.localDate);
        return <li key={slot.id} className="owner-slot" data-state={slot.state}>
          <div><time dateTime={slot.localDate}>{date}</time><p>{stateLabels[slot.state]}</p></div>
          <div className="owner-slot-actions">
            {(slot.state === "available" || slot.state === "opened") && <button
              className="button button-secondary" type="button" aria-label={`Open wish for ${date}`}
              disabled={Boolean(pendingSlot)} onClick={() => void open(slot)}>
              {pendingSlot === slot.id ? "Opening…" : slot.opened ? "Read wish" : "Open wish"}
            </button>}
            {slot.filled && <ConfirmDelete title={`Delete the wish for ${date}?`}
              description="This frees the day. The sender’s gift allowance has already been used."
              label="Delete wish" disabled={Boolean(pendingSlot)} onDelete={async () => {
                await mutate(`${slotPath(slot.id)}/gift`, "DELETE");
                setFeedback(`Wish for ${date} deleted.`);
                router.refresh();
              }} />}
          </div>
        </li>;
      })}
    </ol>
    <dialog ref={dialog} className="wish-dialog" aria-labelledby="opened-title" onClose={() => {
      setReading(undefined);
      setEffect("");
      router.refresh();
    }}>
      {reading && <>
        <h2 id="opened-title">Wish for {reading.date}</h2>
        {reading.gift.artwork && <Image className="opened-artwork" src={reading.gift.artwork.image} width={112} height={112} alt="" />}
        {effect && <div className="gift-reveal" aria-hidden="true">
          <span className={`gift-effect gift-effect--${effect}`}>{effects[effect]}</span>
        </div>}
        <div hidden={Boolean(effect)} className="opened-note">
          <p className="wish-body">{reading.gift.message}</p>
          <p className="wish-sender">From {reading.gift.anonymous ? "an anonymous friend" : reading.gift.senderName}</p>
          <ReportForm slug={slug} giftId={reading.gift.giftId} />
        </div>
        <div className="dialog-actions">
          <button className="button button-secondary" type="button" onClick={() => {
            if (effect) setEffect("");
            else dialog.current?.close();
          }}>{effect ? "Skip animation" : "Close wish"}</button>
        </div>
      </>}
    </dialog>
  </section>;
}
