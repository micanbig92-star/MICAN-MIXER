
import React, { useState } from "react";
import { Download, Music2 } from "lucide-react";

const STORAGE_KEY = "mican-advanced-studio-v1";

const NOTES = [
  "C5", "B4", "A#4", "A4", "G#4", "G4",
  "F#4", "F4", "E4", "D#4", "D4", "C#4",
  "C4", "B3", "A#3", "A3", "G#3", "G3",
  "F#3", "F3", "E3", "D#3", "D3", "C#3"
];

const INSTRUMENTS = {
  Piano: { wave: "triangle", attack: 0.01, release: 0.45, volume: 0.22 },
  Bass: { wave: "sawtooth", attack: 0.02, release: 0.35, volume: 0.18 },
  Synth: { wave: "square", attack: 0.04, release: 0.5, volume: 0.12 }
};

function frequency(note) {
  const match = note.match(/^([A-G]#?)(\d)$/);
  if (!match) return 440;

  const semitones = {
    C: 0, "C#": 1, D: 2, "D#": 3, E: 4,
    F: 5, "F#": 6, G: 7, "G#": 8,
    A: 9, "A#": 10, B: 11
  };

  const midi = (Number(match[2]) + 1) * 12 + semitones[match[1]];
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function audioBufferToWav(buffer) {
  const channels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const frames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frames * blockAlign;

  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  function writeText(offset, value) {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  }

  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, dataSize, true);

  const channelData = [];
  for (let channel = 0; channel < channels; channel++) {
    channelData.push(buffer.getChannelData(channel));
  }

  let offset = 44;

  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][frame]));
      const value = sample < 0
        ? sample * 32768
        : sample * 32767;

      view.setInt16(offset, value, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

export default function StudioExport() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    "Save your Piano Roll session before exporting."
  );

  async function exportMelody() {
    if (busy) return;

    setBusy(true);
    setMessage("Preparing your melody...");

    try {
      const saved = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "null"
      );

      if (!saved || !saved.notes) {
        setMessage("No saved Piano Roll session found. Open Advanced Studio and save first.");
        return;
      }

      const activeNotes = Object.entries(saved.notes)
        .filter(([, active]) => active);

      if (!activeNotes.length) {
        setMessage("Your Piano Roll has no notes yet.");
        return;
      }

      const AudioContextClass =
        window.OfflineAudioContext ||
        window.webkitOfflineAudioContext;

      if (!AudioContextClass) {
        setMessage("WAV rendering is not supported on this browser.");
        return;
      }

      const bpm = Math.max(60, Math.min(200, Number(saved.bpm) || 110));
      const instrument = INSTRUMENTS[saved.instrument] || INSTRUMENTS.Piano;
      const stepDuration = 60 / bpm / 4;
      const barDuration = stepDuration * 16;

      const pianoBars = saved.arrangement?.Piano || [];
      const hasPianoArrangement = pianoBars.some(Boolean);
      const bars = hasPianoArrangement
        ? pianoBars.length || 8
        : 8;

      const duration = barDuration * bars + 1;
      const sampleRate = 44100;

      const offline = new AudioContextClass(
        2,
        Math.ceil(sampleRate * duration),
        sampleRate
      );

      const master = offline.createGain();
      master.gain.value = 0.85;
      master.connect(offline.destination);

      for (const [key] of activeNotes) {
        const [rowText, colText] = key.split("-");
        const row = Number(rowText);
        const col = Number(colText);

        if (
          !Number.isInteger(row) ||
          !Number.isInteger(col) ||
          !NOTES[row] ||
          col < 0 ||
          col > 15
        ) continue;

        for (let bar = 0; bar < bars; bar++) {
          if (hasPianoArrangement && !pianoBars[bar]) continue;

          const start = bar * barDuration + col * stepDuration;
          const end = Math.min(
            duration - 0.02,
            start + instrument.release
          );

          if (end <= start + 0.01) continue;

          const oscillator = offline.createOscillator();
          const gain = offline.createGain();

          oscillator.type = instrument.wave;
          oscillator.frequency.setValueAtTime(
            frequency(NOTES[row]),
            start
          );

          const peak = instrument.volume * 0.8;
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.linearRampToValueAtTime(
            peak,
            Math.min(end - 0.01, start + instrument.attack)
          );
          gain.gain.exponentialRampToValueAtTime(0.0001, end);

          oscillator.connect(gain);
          gain.connect(master);

          oscillator.start(start);
          oscillator.stop(end + 0.02);
        }
      }

      setMessage("Rendering WAV audio...");

      const rendered = await offline.startRendering();
      const wav = audioBufferToWav(rendered);
      const url = URL.createObjectURL(wav);

      const link = document.createElement("a");
      link.href = url;
      link.download = "MICAN-Piano-Melody.wav";
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 10000);

      setMessage(
        "Melody exported successfully. Import MICAN-Piano-Melody.wav into Advanced Mixer."
      );
    } catch (error) {
      console.error(error);
      setMessage("Export failed. Check that your saved Piano Roll session is valid.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="studio-export-launcher">
      <button onClick={exportMelody} disabled={busy}>
        <Music2 size={18} />
        <span>{busy ? "Rendering..." : "Export Melody to Mixer"}</span>
        <Download size={17} />
      </button>
      <small>{message}</small>
    </div>
  );
}
