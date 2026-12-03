import { connection } from "next/server";

export default async function HomePage() {
  await connection();

  return (
    <main>
      <h1>Festival With Friends</h1>
      <p>Share a festival countdown calendar and collect wishes from friends.</p>
    </main>
  );
}
