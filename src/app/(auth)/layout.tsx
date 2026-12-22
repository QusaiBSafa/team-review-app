import { redirect } from "next/navigation";
import { Logo, TypeMark } from "@/components/ui";
import { getUser } from "@/lib/session";
import type { FeedbackType } from "@/lib/types";

const SAMPLES: { type: FeedbackType; text: string }[] = [
  { type: "positive", text: "Stayed calm in the client call and turned the complaint into a clear plan." },
  { type: "negative", text: "Sent the release without a second review, so we had to roll it back." },
  { type: "note", text: "Wants to lead the next project. Talk about it in our one-to-one." },
];

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  if (await getUser()) redirect("/dashboard");
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-2 lg:grid-rows-1">
      <div className="flex flex-col bg-ink p-5 text-white lg:p-12">
        <Logo />
        <div className="hidden max-w-lg flex-1 flex-col justify-center lg:flex">
          <p className="font-display text-4xl leading-tight font-semibold text-balance">
            Write it down while you still remember it.
          </p>
          <ul aria-label="Example notes" className="mt-10 grid gap-3">
            {SAMPLES.map(({ type, text }) => (
              <li key={type} className="flex gap-3.5 rounded-2xl bg-white p-4 leading-relaxed text-ink">
                <TypeMark type={type} /> {text}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <main className="flex justify-center bg-white px-5 py-10 lg:items-center">{children}</main>
    </div>
  );
}
