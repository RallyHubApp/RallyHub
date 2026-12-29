import React from 'react';
import { Volume2 } from 'lucide-react';
import RoundTimer,{KotcSoundCheck} from '@/components/kotc/RoundTimer';

export default function KotcAnnouncementPriorityPreview(){
 return <main className="min-h-screen bg-background text-foreground p-4 sm:p-8">
  <div className="mx-auto max-w-xl space-y-5">
   <header className="space-y-2 border-b pb-4">
    <p className="text-sm font-bold uppercase tracking-wider text-primary">RallyHub · Private rehearsal</p>
    <h1 className="text-2xl sm:text-3xl font-bold flex items-center gap-2"><Volume2 aria-hidden="true"/>King of the Court</h1>
    <h2 className="text-lg font-semibold">Announcement Priority</h2>
    <p className="text-sm text-muted-foreground">Sound test only. No tournament, player, score or live timer data is connected.</p>
   </header>
   <section className="rounded-2xl border p-4 space-y-2"><h3 className="font-bold">Try it on your phone</h3>
    <ol className="list-decimal pl-5 text-sm space-y-2"><li>Connect your Bluetooth speaker and start Spotify or YouTube music.</li><li>Return here. Turn on Announcement Priority and tap Test Full Announcement.</li><li>Listen for the music to quieten for the countdown and return after the instruction. Browser support varies.</li></ol>
   </section>
   <KotcSoundCheck/>
   <section className="space-y-2"><h3 className="font-bold">Try the actual round timer</h3><p className="text-sm text-muted-foreground">This is the same King of the Court countdown, shortened to ten seconds for testing. Normal rounds stay ten minutes (or your chosen duration).</p><RoundTimer localClock playMinutes={10} rehearsalSeconds={10} restMinutes={0} kotcAnnouncementPriority/></section>
  </div>
 </main>
}
