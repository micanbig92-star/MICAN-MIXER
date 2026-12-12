
import React, { useEffect, useRef, useState } from "react";
import {
  Music2, Mic, Disc3, AudioLines, FolderOpen,
  Play, Pause, Square, Plus, Download, Save,
  Volume2, Trash2, Headphones, Waves, Drum, Upload
} from "lucide-react";

const initialPads = [
  { name: "KICK", frequency: 90, type: "kick" },
  { name: "SNARE", frequency: 180, type: "snare" },
  { name: "CLAP", frequency: 230, type: "clap" },
  { name: "HI-HAT", frequency: 700, type: "hat" },
  { name: "OPEN HAT", frequency: 500, type: "openhat" },
  { name: "TOM", frequency: 130, type: "tom" },
  { name: "PERC", frequency: 400, type: "perc" },
  { name: "BASS", frequency: 55, type: "bass" }
];

const defaultPattern = {
  KICK: [true,false,false,false,true,false,false,false,true,false,false,false,true,false,false,false],
  SNARE: [false,false,false,false,true,false,false,false,false,false,false,false,true,false,false,false],
  HIHAT: [true,false,true,false,true,false,true,false,true,false,true,false,true,false,true,false],
  PERC: [false,false,true,false,false,false,true,false,false,false,true,false,false,false,true,false]
};

export default function App() {
  const [tab, setTab] = useState("studio");
  const [bpm, setBpm] = useState(110);
  const [projectName, setProjectName] = useState("My First Beat");
  const [tracks, setTracks] = useState([]);
  const [recording, setRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState("");
  const [playingId, setPlayingId] = useState(null);
  const [masterVolume, setMasterVolume] = useState(80);
  const [message, setMessage] = useState("");

  const [pattern, setPattern] = useState(defaultPattern);
  const [isSequencing, setIsSequencing] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);

  const audioContext = useRef(null);
  const recorder = useRef(null);
  const chunks = useRef([]);
  const streamRef = useRef(null);
  const fileInput = useRef(null);
  const sequenceStep = useRef(0);
  const patternRef = useRef(pattern);

  function notify(text) {
    setMessage(text);
    window.setTimeout(() => setMessage(""), 2500);
  }

  function getAudioContext() {
    if (!audioContext.current) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;

      if (!AudioCtx) {
        notify("Your browser does not support audio playback.");
        return null;
      }

      audioContext.current = new AudioCtx();
    }

    if (audioContext.current.state === "suspended") {
      audioContext.current.resume();
    }

    return audioContext.current;
  }

  function playPad(pad) {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.connect(gain);
    gain.connect(ctx.destination);

    if (pad.type === "kick") {
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(150, now);
      oscillator.frequency.exponentialRampToValueAtTime(45, now + 0.22);
      gain.gain.setValueAtTime(0.9, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      oscillator.start(now);
      oscillator.stop(now + 0.36);
      return;
    }

    if (
      pad.type === "hat" ||
      pad.type === "openhat" ||
      pad.type === "snare" ||
      pad.type === "clap"
    ) {
      const duration = pad.type === "openhat" ? 0.35 : 0.16;
      const length = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);

      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noise = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const noiseGain = ctx.createGain();

      noise.buffer = buffer;
      filter.type = "highpass";
      filter.frequency.value =
        pad.type === "hat" || pad.type === "openhat" ? 6500 : 1000;

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(ctx.destination);

      noiseGain.gain.setValueAtTime(
        pad.type === "clap" ? 0.35 : 0.45,
        now
      );

      noiseGain.gain.exponentialRampToValueAtTime(
        0.001,
        now + duration
      );

      noise.start(now);
      return;
    }

    oscillator.type = pad.type === "bass" ? "sawtooth" : "triangle";
    oscillator.frequency.setValueAtTime(pad.frequency, now);

    gain.gain.setValueAtTime(0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    oscillator.start(now);
    oscillator.stop(now + 0.46);
  }

  // BEAT SEQUENCER

  useEffect(() => {
    patternRef.current = pattern;
  }, [pattern]);

  function togglePatternStep(row, index) {
    setPattern(previous => ({
      ...previous,
      [row]: previous[row].map((active, step) =>
        step === index ? !active : active
      )
    }));
  }

  function triggerSequenceStep(step) {
    const currentPattern = patternRef.current;

    if (currentPattern.KICK[step]) {
      playPad({ type: "kick", frequency: 90 });
    }

    if (currentPattern.SNARE[step]) {
      playPad({ type: "snare", frequency: 180 });
    }

    if (currentPattern.HIHAT[step]) {
      playPad({ type: "hat", frequency: 700 });
    }

    if (currentPattern.PERC[step]) {
      playPad({ type: "perc", frequency: 400 });
    }
  }

  function startSequence() {
    if (isSequencing) return;

    getAudioContext();
    sequenceStep.current = 0;
    setCurrentStep(-1);
    setIsSequencing(true);
  }

  function stopSequence() {
    setIsSequencing(false);
    setCurrentStep(-1);
    sequenceStep.current = 0;
  }

  useEffect(() => {
    if (!isSequencing) return;

    const interval = (60000 / bpm) / 4;

    const timer = window.setInterval(() => {
      const step = sequenceStep.current;

      setCurrentStep(step);
      triggerSequenceStep(step);

      sequenceStep.current = (step + 1) % 16;
    }, interval);

    return () => window.clearInterval(timer);
  }, [isSequencing, bpm]);

  // VOICE RECORDING

  async function startRecording() {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        notify("Microphone recording is not supported here.");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true
      });

      streamRef.current = stream;
      chunks.current = [];

      const mediaRecorder = new MediaRecorder(stream);
      recorder.current = mediaRecorder;

      mediaRecorder.ondataavailable = event => {
        if (event.data.size > 0) {
          chunks.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunks.current, {
          type: mediaRecorder.mimeType || "audio/webm"
        });

        const url = URL.createObjectURL(blob);

        setRecordedUrl(old => {
          if (old) URL.revokeObjectURL(old);
          return url;
        });

        stream.getTracks().forEach(track => track.stop());
        streamRef.current = null;

        notify("Recording ready. You can download it.");
      };

      mediaRecorder.start();
      setRecording(true);
      notify("Recording started");
    } catch (error) {
      notify("Microphone permission was not granted or is unavailable.");
    }
  }

  function stopRecording() {
    if (recorder.current && recorder.current.state !== "inactive") {
      recorder.current.stop();
    }

    setRecording(false);
  }

  // IMPORTED AUDIO TRACKS

  function addAudio(event) {
    const files = Array.from(event.target.files || []);

    const newTracks = files.map(file => ({
      id: crypto.randomUUID(),
      name: file.name,
      url: URL.createObjectURL(file),
      volume: 80,
      file
    }));

    setTracks(current => [...current, ...newTracks]);
    event.target.value = "";

    if (newTracks.length) {
      notify(`${newTracks.length} audio track(s) imported`);
    }
  }

  function removeTrack(id) {
    const audio = document.getElementById(`audio-${id}`);

    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }

    setTracks(current => {
      const track = current.find(item => item.id === id);

      if (track) {
        URL.revokeObjectURL(track.url);
      }

      return current.filter(item => item.id !== id);
    });

    setPlayingId(null);
  }

  function changeVolume(id, volume) {
    setTracks(current =>
      current.map(track =>
        track.id === id ? { ...track, volume } : track
      )
    );

    const audio = document.getElementById(`audio-${id}`);

    if (audio) {
      audio.volume = (volume / 100) * (masterVolume / 100);
    }
  }

  function toggleTrack(track) {
    const audio = document.getElementById(`audio-${track.id}`);

    if (!audio) return;

    if (!audio.paused) {
      audio.pause();
      setPlayingId(current =>
        current === track.id || current === "all" ? null : current
      );
    } else {
      audio.volume = (track.volume / 100) * (masterVolume / 100);

      audio.play()
        .then(() => setPlayingId(track.id))
        .catch(() => notify("Could not play this audio file."));

      audio.onended = () => setPlayingId(null);
    }
  }

  // PLAY ALL TRACKS TOGETHER

  function playAllTracks() {
    if (!tracks.length) {
      notify("Import audio tracks first.");
      return;
    }

    const audioElements = tracks.map(track =>
      document.getElementById(`audio-${track.id}`)
    );

    audioElements.forEach((audio, index) => {
      if (!audio) return;

      audio.currentTime = 0;
      audio.volume =
        (tracks[index].volume / 100) * (masterVolume / 100);

      audio.play().catch(() => {
        notify("One or more tracks could not play.");
      });
    });

    setPlayingId("all");
  }

  // STOP ALL TRACKS

  function stopAllTracks() {
    tracks.forEach(track => {
      const audio = document.getElementById(`audio-${track.id}`);

      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
    });

    setPlayingId(null);
  }

  // MASTER VOLUME

  function changeMasterVolume(value) {
    setMasterVolume(value);

    tracks.forEach(track => {
      const audio = document.getElementById(`audio-${track.id}`);

      if (audio) {
        audio.volume = (track.volume / 100) * (value / 100);
      }
    });
  }

  // PROJECT SETTINGS

  function saveProject() {
    const project = {
      name: projectName,
      bpm,
      pattern,
      updatedAt: new Date().toISOString(),
      trackNames: tracks.map(track => track.name)
    };

    try {
      localStorage.setItem(
        "mican-studio-project",
        JSON.stringify(project)
      );

      notify("Project settings saved on this device.");
    } catch {
      notify("Could not save project settings.");
    }
  }

  useEffect(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("mican-studio-project") || "null"
      );

      if (saved) {
        setProjectName(saved.name || "My First Beat");
        setBpm(saved.bpm || 110);

        if (saved.pattern) {
          setPattern(saved.pattern);
        }
      }
    } catch {
      // Ignore invalid saved settings.
    }
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }

      if (audioContext.current) {
        audioContext.current.close();
      }
    };
  }, []);

  // MAIN INTERFACE

  return (
    <div className="app">

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <AudioLines size={25} />
          </div>

          <div>
            <strong>MICAN</strong>
            <span>MUSIC STUDIO</span>
          </div>
        </div>

        <p className="side-label">WORKSPACE</p>

        <button
          className={tab === "studio" ? "nav active" : "nav"}
          onClick={() => setTab("studio")}
        >
          <Disc3 /> Studio
        </button>

        <button
          className={tab === "beats" ? "nav active" : "nav"}
          onClick={() => setTab("beats")}
        >
          <Drum /> Beat Maker
        </button>

        <button
          className={tab === "record" ? "nav active" : "nav"}
          onClick={() => setTab("record")}
        >
          <Mic /> Voice Recording
        </button>

        <button
          className={tab === "tracks" ? "nav active" : "nav"}
          onClick={() => setTab("tracks")}
        >
          <Waves /> My Tracks
        </button>

        <div className="sidebar-bottom">
          <div className="offline">
            <span /> Studio workspace
          </div>

          <small>
            MICAN MUSIC STUDIO
            <br />
            Version 1.0.0
          </small>
        </div>
      </aside>

      <main className="main">

        <header className="topbar">
          <div>
            <span className="eyebrow">YOUR CREATIVE SPACE</span>
            <h1>Music Studio</h1>
          </div>

          <button className="save-button" onClick={saveProject}>
            <Save size={17} /> Save Project
          </button>
        </header>

        <section className="project-bar">
          <div>
            <span className="muted">CURRENT PROJECT</span>

            <input
              value={projectName}
              onChange={event => setProjectName(event.target.value)}
              aria-label="Project name"
            />
          </div>

          <div className="bpm-control">
            <span>BPM</span>
            <strong>{bpm}</strong>

            <input
              type="range"
              min="60"
              max="200"
              value={bpm}
              onChange={event => setBpm(Number(event.target.value))}
            />
          </div>
        </section>

        {/* STUDIO HOME */}

        {tab === "studio" && (
          <>
            <section className="welcome">
              <div>
                <span className="eyebrow">CREATE SOMETHING GREAT</span>

                <h2>
                  Your sound.
                  <br />
                  <em>Your studio.</em>
                </h2>

                <p>
                  Make beats, record your voice and build your next song.
                </p>

                <button
                  className="primary-button"
                  onClick={() => setTab("beats")}
                >
                  <Plus size={18} /> Start making music
                </button>
              </div>

              <div className="hero-art">
                <AudioLines size={115} strokeWidth={1.1} />
                <span>MICAN<br />STUDIO</span>
              </div>
            </section>

            <h3 className="section-heading">Your tools</h3>

            <div className="tool-grid">
              <button
                className="tool-card purple"
                onClick={() => setTab("beats")}
              >
                <Drum />
                <strong>Beat Maker</strong>
                <span>Create drum patterns and rhythms</span>
              </button>

              <button
                className="tool-card blue"
                onClick={() => setTab("record")}
              >
                <Mic />
                <strong>Voice Recording</strong>
                <span>Record vocals with your microphone</span>
              </button>

              <button
                className="tool-card orange"
                onClick={() => fileInput.current?.click()}
              >
                <FolderOpen />
                <strong>Import Audio</strong>
                <span>Add audio files to your project</span>
              </button>

              <button
                className="tool-card green"
                onClick={() => setTab("tracks")}
              >
                <Waves />
                <strong>Track Mixer</strong>
                <span>Play and control imported tracks</span>
              </button>
            </div>
          </>
        )}

        {/* BEAT SEQUENCER */}

        {tab === "beats" && (
          <section className="panel sequencer-panel">

            <div className="panel-heading">
              <div>
                <span className="eyebrow">MICAN RHYTHM ENGINE</span>
                <h2>Beat Sequencer</h2>
              </div>

              <span className="live-tag">
                ● {isSequencing ? "PLAYING" : "READY"}
              </span>
            </div>

            <p className="muted">
              Build a 16-step drum pattern. Tap the squares to activate or deactivate beats.
            </p>

            <div className="sequencer-controls">
              {!isSequencing ? (
                <button
                  className="primary-button"
                  onClick={startSequence}
                >
                  <Play size={17} /> Play Beat
                </button>
              ) : (
                <button
                  className="stop-button"
                  onClick={stopSequence}
                >
                  <Square size={17} /> Stop Beat
                </button>
              )}

              <span className="sequence-tempo">
                TEMPO <strong>{bpm} BPM</strong>
              </span>
            </div>

            <div className="sequencer">

              <div className="step-numbers">
                <div className="row-name">DRUM</div>

                {Array.from({ length: 16 }, (_, index) => (
                  <div
                    key={index}
                    className={
                      currentStep === index
                        ? "step-number current"
                        : "step-number"
                    }
                  >
                    {index + 1}
                  </div>
                ))}
              </div>

              {[
                { id: "KICK", label: "KICK" },
                { id: "SNARE", label: "SNARE" },
                { id: "HIHAT", label: "HI-HAT" },
                { id: "PERC", label: "PERC" }
              ].map(row => (
                <div className="sequencer-row" key={row.id}>
                  <div className="row-name">{row.label}</div>

                  {pattern[row.id].map((active, index) => (
                    <button
                      key={index}
                      aria-label={`${row.label} step ${index + 1}`}
                      aria-pressed={active}
                      onClick={() => togglePatternStep(row.id, index)}
                      className={[
                        "sequence-cell",
                        active ? "enabled" : "",
                        currentStep === index ? "playing-step" : "",
                        index % 4 === 0 ? "beat-start" : ""
                      ].join(" ")}
                    />
                  ))}
                </div>
              ))}
            </div>

            <div className="sequencer-actions">
              <button
                className="secondary-button"
                onClick={() => {
                  stopSequence();

                  setPattern({
                    KICK: Array(16).fill(false),
                    SNARE: Array(16).fill(false),
                    HIHAT: Array(16).fill(false),
                    PERC: Array(16).fill(false)
                  });
                }}
              >
                Clear Pattern
              </button>

              <button
                className="secondary-button"
                onClick={() => {
                  stopSequence();
                  setPattern(defaultPattern);
                }}
              >
                Reset Pattern
              </button>
            </div>

            <div className="hint">
              16 STEPS · 4 DRUM CHANNELS · LIVE RHYTHM PLAYBACK
            </div>
          </section>
        )}

        {/* VOICE RECORDING */}

        {tab === "record" && (
          <section className="panel recording-panel">

            <div className="panel-heading">
              <div>
                <span className="eyebrow">VOCAL BOOTH</span>
                <h2>Voice Recording</h2>
              </div>

              <Mic size={28} />
            </div>

            <div className="record-circle">
              <div
                className={
                  recording
                    ? "record-dot is-recording"
                    : "record-dot"
                }
              />
            </div>

            <h3>
              {recording ? "Recording in progress" : "Ready to record?"}
            </h3>

            <p className="muted">
              Allow microphone access when your device asks.
            </p>

            {!recording ? (
              <button
                className="record-button"
                onClick={startRecording}
              >
                <Mic size={19} /> Start Recording
              </button>
            ) : (
              <button
                className="stop-button"
                onClick={stopRecording}
              >
                <Square size={17} /> Stop Recording
              </button>
            )}

            {recordedUrl && (
              <div className="record-result">
                <strong>Your recording is ready</strong>

                <audio controls src={recordedUrl} />

                <a
                  className="download-button"
                  href={recordedUrl}
                  download="mican-vocal-recording.webm"
                >
                  <Download size={17} /> Download recording
                </a>
              </div>
            )}
          </section>
        )}

        {/* TRACK MIXER */}

        {tab === "tracks" && (
          <section className="panel">

            <div className="panel-heading">
              <div>
                <span className="eyebrow">AUDIO WORKSPACE</span>
                <h2>Track Mixer</h2>
              </div>

              <button
                className="primary-button small"
                onClick={() => fileInput.current?.click()}
              >
                <Upload size={17} /> Import Audio
              </button>
            </div>

            {tracks.length > 0 && (
              <div
                style={{
                  margin: "22px 0",
                  padding: "17px",
                  border: "1px solid #394767",
                  borderRadius: "12px",
                  background: "#172238"
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "12px",
                    marginBottom: "20px"
                  }}
                >
                  <button
                    className="primary-button"
                    onClick={playAllTracks}
                  >
                    <Play size={17} /> Play All
                  </button>

                  <button
                    className="stop-button"
                    onClick={stopAllTracks}
                  >
                    <Square size={17} /> Stop All
                  </button>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    color: "#c4cce0",
                    fontSize: "12px",
                    flexWrap: "wrap"
                  }}
                >
                  <Volume2 size={19} />

                  <strong>MASTER VOLUME</strong>

                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={masterVolume}
                    onChange={event =>
                      changeMasterVolume(Number(event.target.value))
                    }
                    style={{ flex: 1, minWidth: "80px" }}
                  />

                  <span>{masterVolume}%</span>
                </div>
              </div>
            )}

            {tracks.length === 0 ? (
              <div className="empty">
                <Headphones size={45} />
                <h3>No tracks yet</h3>
                <p>Import an audio file to begin your mix.</p>

                <button
                  className="primary-button"
                  onClick={() => fileInput.current?.click()}
                >
                  <Plus size={17} /> Add audio track
                </button>
              </div>
            ) : (
              <div className="track-list">
                {tracks.map((track, index) => (
                  <div className="track" key={track.id}>

                    <div className="track-icon">
                      <Music2 />
                    </div>

                    <div className="track-info">
                      <strong>{track.name}</strong>
                      <span>Audio track {index + 1}</span>
                    </div>

                    <button
                      className="icon-button"
                      onClick={() => toggleTrack(track)}
                      aria-label="Play or pause"
                    >
                      {playingId === track.id ? <Pause /> : <Play />}
                    </button>

                    <div className="volume-control">
                      <Volume2 size={16} />

                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={track.volume}
                        onChange={event =>
                          changeVolume(
                            track.id,
                            Number(event.target.value)
                          )
                        }
                      />

                      <span>{track.volume}%</span>
                    </div>

                    <button
                      className="icon-button danger"
                      onClick={() => removeTrack(track.id)}
                      aria-label="Delete track"
                    >
                      <Trash2 />
                    </button>

                    <audio
                      id={`audio-${track.id}`}
                      src={track.url}
                      preload="metadata"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <input
          ref={fileInput}
          type="file"
          accept="audio/*"
          multiple
          hidden
          onChange={addAudio}
        />

        <footer>
          MICAN MUSIC STUDIO <span>·</span> CREATE WITHOUT LIMITS
        </footer>

      </main>

      {message && <div className="toast">{message}</div>}

    </div>
  );
}
