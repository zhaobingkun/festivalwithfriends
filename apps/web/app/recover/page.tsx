import type { Metadata } from "next";
import { RecoverForm } from "./recover-form";

export const metadata: Metadata = {
  title: "Recover Your Calendar",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function RecoverPage() {
  return <main className="shell interior" id="main-content">
    <div className="interior-heading">
      <p className="overline">Owner access</p>
      <h1>Recover your calendar</h1>
      <p>Paste the private recovery link you saved when you created your calendar.</p>
    </div>
    <RecoverForm />
  </main>;
}
