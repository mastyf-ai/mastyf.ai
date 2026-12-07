import { ConsoleTabs } from '@/components/foresight-console/ConsoleTabs';

export default function ForesightLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="dhead">
        <div>
          <h1>Foresight-L</h1>
          <p>
            Judges each action an agent is about to take by its likely consequences, after your own rules have allowed it, and stops the harmful ones before
            they run. Every decision is signed.
          </p>
        </div>
      </header>
      <ConsoleTabs />
      <div className="fc">{children}</div>
    </>
  );
}
