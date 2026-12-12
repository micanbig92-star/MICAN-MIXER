
import React, { useEffect, useRef, useState } from "react";
import {
  Piano, Play, Square, Save, Trash2, Music2, Layers,
  Volume2, ChevronDown, ChevronUp
} from "lucide-react";
import "./advanced-studio.css";

const STORAGE_KEY = "mican-advanced-studio-v1";
const STEPS = 16;
const NOTES = [
  "C5", "B4", "A#4", "A4", "G#4", "G4",
  "F#4", "F4", "E4", "D#4", "D4", "C#4",
  "C4", "B3", "A#3", "A3", "G#3", "G3",
  "F#3", "F3", "E3", "D#3", "D3", "C#3"
];

const INSTRUMENTS = {
  Piano: { wave: "triangle", attack: 0.01, release: 0.55, volume: 0.22 },
  Bass: { wave: "sawtooth", attack: 0.02, release: 0.35, volume: 0.18 },
  Synth: { wave: "square", attack: 0.04, release: 0.7, volume: 0.12 }
};

const SECTIONS = ["Intro", "Verse", "Chorus", "Bridge", "Outro"];
const LANES = ["Drums", "Piano", "Bass", "Synth", "Vocals"];

function emptyNotes() {
  return {};
}

function emptyArrangement() {
  return Object.fromEntries(
    LANES.map(lane => [lane, Array(8).fill(false)])
  );
}

function noteFrequency(note) {
  const match = note.match(/^([A-G]#?)(\d)$/);
  if (!match) return 440;
  const semitones = {
    C: 0, "C#": 1, D: 2, "D#": 3, E: 4,
    F: 5, "F#": 6, G: 7, "G#": 8, A: 9,
    "A#": 10, B: 11
  };
  const midi = (Number(match[2]) + 1) * 12 + semitones[match[1]];
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export default function AdvancedStudio() {
  const [open, setOpen] = useState(false);
  const [instrument, setInstrument] = useState("Piano");
  const [notes, setNotes] = useState(emptyNotes);
  const [arrangement, setArrangement] = useState(emptyArrangement);
  const [section, setSection] = useState("Intro");
  const [bpm, setBpm] = useState(110);
  const [volume, setVolume] = useState(70);
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(-1);
  const [message, setMessage] = useState("Your advanced workspace is ready.");
  const [showArranger, setShowArranger] = useState(true);
  const audioRef = useRef(null);
  const timerRef = useRef(null);
  const stepRef = useRef(0);
  const notesRef = useRef(notes);
  const instrumentRef = useRef(instrument);
  const volumeRef = useRef(volume);

  useEffect(() => {
    notesRef.current = notes;
    instrumentRef.current = instrument;
    volumeRef.current = volume;
  }, [notes, instrument, volume]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved) {
        setNotes(saved.notes || {});
        setArrangement(saved.arrangement || emptyArrangement());
        setBpm(saved.bpm || 110);
        setInstrument(saved.instrument || "Piano");
      }
    } catch {
      setMessage("A previous advanced session could not be loaded.");
    }
  }, []);

  useEffect(() => {
    if (!playing) return;
    timerRef.current = window.setInterval(() => {
      const current = stepRef.current;
      setStep(current);
      const activeNotes = notesRef.current;
      Object.entries(activeNotes).forEach(([key, active]) => {
        const [row, col] = key.split("-");
        if (Number(col) === current && active) {
          const note = NOTES[Number(row)];
          playNote(note, instrumentRef.current);
        }
      });
      stepRef.current = (current + 1) % STEPS;
    }, 60000 / bpm / 4);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [playing, bpm]);

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (audioRef.current) audioRef.current.close();
  }, []);

  function getAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      setMessage("Audio playback is not supported on this device.");
      return null;
    }
    if (!audioRef.current) audioRef.current = new AudioContextClass();
    if (audioRef.current.state === "suspended") audioRef.current.resume();
    return audioRef.current;
  }

  function playNote(note, selectedInstrument = instrument) {
    const ctx = getAudio();
    if (!ctx) return;
    const settings = INSTRUMENTS[selectedInstrument] || INSTRUMENTS.Piano;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    oscillator.type = settings.wave;
    oscillator.frequency.setValueAtTime(noteFrequency(note), now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(
      settings.volume * volumeRef.current / 100,
      now + settings.attack
    );
    gain.gain.exponentialRampToValueAtTime(
      0.001, now + settings.release
    );
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(now);
    oscillator.stop(now + settings.release + 0.05);
  }

  function toggleNote(row, col) {
    const key = `${row}-${col}`;
    setNotes(old => ({ ...old, [key]: !old[key] }));
  }

  function clearMelody() {
    if (!window.confirm("Clear all notes in this piano roll?")) return;
    setNotes({});
    setMessage("Piano Roll cleared.");
  }

  function stopPlayback() {
    setPlaying(false);
    setStep(-1);
    stepRef.current = 0;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  }

  function saveWorkspace() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        notes,
        arrangement,
        bpm,
        instrument
      }));
      setMessage("Advanced Studio saved on this device.");
    } catch {
      setMessage("Could not save. Device storage may be full.");
    }
  }

  function toggleArrangement(lane, index) {
    setArrangement(old => ({
      ...old,
      [lane]: old[lane].map((active, i) => i === index ? !active : active)
    }));
  }

  function clearArrangement() {
    if (!window.confirm("Clear the entire song arrangement?")) return;
    setArrangement(emptyArrangement());
    setMessage("Song arrangement cleared.");
  }

  function exportSession() {
    const data = {
      app: "MICAN MUSIC STUDIO",
      format: "mican-advanced-session",
      version: 1,
      bpm,
      instrument,
      notes,
      arrangement,
      exportedAt: new Date().toISOString()
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "mican-advanced-session.json";
    link.click();
    URL.revokeObjectURL(url);
    setMessage("Session file exported.");
  }

  function startPlayback() {
    getAudio();
    stepRef.current = 0;
    setStep(0);
    setPlaying(true);
    setMessage("Playing your piano melody.");
  }

  return (
    <>
      <button
        className="advanced-launcher"
        onClick={() => setOpen(true)}
        aria-label="Open Advanced Studio"
      >
        <Piano size={19} />
        <span>Advanced Studio</span>
      </button>

      {open && (
        <div className="advanced-overlay">
          <div className="advanced-window">
            <header className="advanced-header">
              <div className="advanced-brand">
                <span className="advanced-logo"><Music2 size={22} /></span>
                <div>
                  <strong>MICAN ADVANCED STUDIO</strong>
                  <small>PIANO ROLL · INSTRUMENTS · ARRANGER</small>
                </div>
              </div>
              <button className="advanced-close" onClick={() => {
                stopPlayback();
                setOpen(false);
              }}>Close ×</button>
            </header>

            <div className="advanced-toolbar">
              <div className="advanced-tempo">
                <label>PROJECT TEMPO</label>
                <strong>{bpm} BPM</strong>
                <input
                  type="range"
                  min="60"
                  max="200"
                  value={bpm}
                  onChange={e => setBpm(Number(e.target.value))}
                />
              </div>
              <div className="advanced-actions">
                {!playing ? (
                  <button className="advanced-play" onClick={startPlayback}>
                    <Play size={16} /> Play Melody
                  </button>
                ) : (
                  <button className="advanced-stop" onClick={stopPlayback}>
                    <Square size={16} /> Stop
                  </button>
                )}
                <button onClick={saveWorkspace}><Save size={16} /> Save</button>
                <button onClick={exportSession}><Layers size={16} /> Export</button>
              </div>
            </div>

            <section className="advanced-panel">
              <div className="advanced-section-heading">
                <div>
                  <span>MELODY CREATION</span>
                  <h2><Piano size={22} /> Piano Roll</h2>
                </div>
                <button className="advanced-clear" onClick={clearMelody}>
                  <Trash2 size={15} /> Clear notes
                </button>
              </div>

              <div className="instrument-picker">
                <label>VIRTUAL INSTRUMENT</label>
                {Object.keys(INSTRUMENTS).map(name => (
                  <button
                    key={name}
                    className={instrument === name ? "selected" : ""}
                    onClick={() => setInstrument(name)}
                  >
                    {name}
                  </button>
                ))}
                <div className="instrument-volume">
                  <Volume2 size={15} />
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={volume}
                    onChange={e => setVolume(Number(e.target.value))}
                  />
                  <small>{volume}%</small>
                </div>
              </div>

              <p className="advanced-hint">
                Tap a grid square to add or remove a note. Tap a note name to hear it.
              </p>

              <div className="piano-scroll">
                <div className="piano-grid">
                  <div className="piano-corner">NOTE</div>
                  {Array.from({ length: STEPS }, (_, i) => (
                    <div
                      key={i}
                      className={`piano-step-label ${step === i ? "playing" : ""}`}
                    >
                      {i + 1}
                    </div>
                  ))}
                  {NOTES.map((note, row) => (
                    <React.Fragment key={note}>
                      <button
                        className={`piano-note-name ${note.includes("#") ? "black-key" : ""}`}
                        onClick={() => playNote(note)}
                      >
                        {note}
                      </button>
                      {Array.from({ length: STEPS }, (_, col) => {
                        const active = Boolean(notes[`${row}-${col}`]);
                        return (
                          <button
                            key={`${row}-${col}`}
                            aria-label={`${note}, step ${col + 1}`}
                            onClick={() => toggleNote(row, col)}
                            className={[
                              "piano-cell",
                              active ? "note-active" : "",
                              step === col ? "step-playing" : "",
                              col % 4 === 0 ? "bar-start" : ""
                            ].join(" ")}
                          />
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </section>

            <section className="advanced-panel arranger-panel">
              <button
                className="arranger-toggle"
                onClick={() => setShowArranger(!showArranger)}
              >
                <div>
                  <span>SONG STRUCTURE</span>
                  <h2><Layers size={22} /> Song Arranger</h2>
                </div>
                {showArranger ? <ChevronUp /> : <ChevronDown />}
              </button>

              {showArranger && (
                <>
                  <div className="arranger-topline">
                    <p>Build your song by activating sections on each lane.</p>
                    <button className="advanced-clear" onClick={clearArrangement}>
                      <Trash2 size={15} /> Clear arrangement
                    </button>
                  </div>
                  <div className="arranger-grid">
                    <div className="arranger-corner">TRACK</div>
                    {Array.from({ length: 8 }, (_, i) => (
                      <div className="bar-number" key={i}>BAR {i + 1}</div>
                    ))}
                    {LANES.map(lane => (
                      <React.Fragment key={lane}>
                        <div className="arranger-lane">{lane}</div>
                        {arrangement[lane].map((active, index) => (
                          <button
                            key={`${lane}-${index}`}
                            className={`arranger-block ${active ? "block-active" : ""}`}
                            onClick={() => toggleArrangement(lane, index)}
                            aria-label={`${lane}, bar ${index + 1}`}
                          >
                            {active ? "●" : "+"}
                          </button>
                        ))}
                      </React.Fragment>
                    ))}
                  </div>
                  <div className="section-picker">
                    <label>SONG SECTION</label>
                    {SECTIONS.map(name => (
                      <button
                        key={name}
                        className={section === name ? "selected" : ""}
                        onClick={() => setSection(name)}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  <p className="arranger-note">
                    Selected section: <strong>{section}</strong>. The arranger grid is your song layout planner.
                    Activate blocks to map where each track should play.
                  </p>
                </>
              )}
            </section>

            <div className="advanced-footer">
              <span className="advanced-status-dot" />
              {message}
              <span className="advanced-footer-brand">MICAN MUSIC STUDIO</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
