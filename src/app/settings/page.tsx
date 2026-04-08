import { SettingsForm } from "@/components/SettingsForm";

export default function SettingsPage() {
  return (
    <main className="relative overflow-hidden bg-[linear-gradient(180deg,#f8f4e9_0%,#f2ede2_48%,#ece7dc_100%)] px-6 py-10">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute top-16 left-1/2 h-72 w-72 -translate-x-[24rem] rounded-full bg-[#dcebe3] blur-3xl" />
        <div className="absolute top-28 right-[-5rem] h-80 w-80 rounded-full bg-[#e2edf6] blur-3xl" />
        <div className="absolute bottom-0 left-1/2 h-64 w-[30rem] -translate-x-1/2 rounded-full bg-white/45 blur-3xl" />
      </div>

      <div className="relative mx-auto flex w-full max-w-4xl flex-col gap-8">
        <SettingsForm />
      </div>
    </main>
  );
}
