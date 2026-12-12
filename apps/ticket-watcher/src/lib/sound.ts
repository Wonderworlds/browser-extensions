/** One note of an alert: frequency (Hz), start and length (s). */
export interface Note {
  frequency: number;
  start: number;
  duration: number;
}

/** A bright rising arpeggio, three times, for a ticket; a lower double beep for a blocked page. */
export function alertMelody(kind: "available" | "blocked"): Note[] {
  if (kind === "blocked") {
    return [0, 0.5].flatMap((offset) => [
      { frequency: 440, start: offset, duration: 0.18 },
      { frequency: 349, start: offset + 0.2, duration: 0.22 },
    ]);
  }
  return [0, 0.8, 1.6].flatMap((offset) =>
    [784, 988, 1175, 1568].map((frequency, index) => ({
      frequency,
      start: offset + index * 0.12,
      duration: 0.14,
    })),
  );
}

/** Plays the melody with Web Audio (no audio file to ship) and resolves when it ends. */
export async function playAlert(context: AudioContext, kind: "available" | "blocked") {
  const notes = alertMelody(kind);
  const gain = context.createGain();
  gain.gain.value = 0.35;
  gain.connect(context.destination);
  for (const note of notes) {
    const oscillator = context.createOscillator();
    oscillator.type = "square";
    oscillator.frequency.value = note.frequency;
    oscillator.connect(gain);
    oscillator.start(context.currentTime + note.start);
    oscillator.stop(context.currentTime + note.start + note.duration);
  }
  const end = Math.max(...notes.map((note) => note.start + note.duration));
  await new Promise((resolve) => setTimeout(resolve, end * 1000 + 100));
  await context.close();
}
