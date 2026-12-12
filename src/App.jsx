
import React, { useEffect, useRef, useState } from "react";
import {
  Music2, Mic, Disc3, AudioLines, FolderOpen,
  Play, Pause, Square, Plus, Download, Save,
  Volume2, Trash2, Headphones, Waves, Drum, Upload,
  CircleDot
} from "lucide-react";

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
  const [isMixRecording, setIsMixRecording] = useState(false);
  const [mixUrl, setMixUrl] = useState("");
  const [mixFileName, setMixFileName] = useState("mican-mix.webm");

  const audioContext = useRef(null);
  const recorder = useRef(null);
  const chunks = useRef([]);
  const streamRef = useRef(null);
  const fileInput = useRef(null);
  const sequenceStep = useRef(0);
  const patternRef = useRef(pattern);
  const mediaSources = useRef(new Map());
  const mixDestination = useRef(null);
  const mixRecorder = useRef(null);
  const mixChunks = useRef([]);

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

    if (["hat", "openhat", "snare", "clap"].includes(pad.type)) {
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
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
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
    const p = patternRef.current;

    if (p.KICK[step]) playPad({ type: "kick", frequency: 90 });
    if (p.SNARE[step]) playPad({ type: "snare", frequency: 180 });
    if (p.HIHAT[step]) playPad({ type: "hat", frequency: 700 });
    if (p.PERC[step]) playPad({ type: "perc", frequency: 400 });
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

    const timer = window.setInterval(() => {
      const step = sequenceStep.current;
      setCurrentStep(step);
      triggerSequenceStep(step);
      sequenceStep.current = (step + 1) % 16;
    }, (60000 / bpm) / 4);

    return () => window.clearInterval(timer);
  }, [isSequencing, bpm]);

  // VOICE RECORDING

  async function startRecording() {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        notify("Microphone recording is not supported here.");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunks.current = [];

      const mediaRecorder = new MediaRecorder(stream);
      recorder.current = mediaRecorder;

      mediaRecorder.ondataavailable = event => {
        if (event.data.size) chunks.current.push(event.data);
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
        notify("Voice recording is ready.");
      };

      mediaRecorder.start();
      setRecording(true);
      notify("Recording started.");
    } catch {
      notify("Microphone permission is unavailable.");
    }
  }

  function stopRecording() {
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
    }
    setRecording(false);
  }

  // AUDIO IMPORT

  function addAudio(event) {
    const files = Array.from(event.target.files || []);

    const newTracks = files.map(file => ({
      id: crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`,
      name: file.name,
      url: URL.createObjectURL(file),
      volume: 80,
      file
    }));

    setTracks(current => [...current, ...newTracks]);
    event.target.value = "";

    if (newTracks.length) notify(`${newTracks.length} track(s) imported.`);
  }

  function getTrackAudio(track) {
    return document.getElementById(`audio-${track.id}`);
  }

  function connectTrackForMix(track) {
    const ctx = getAudioContext();
    const audio = getTrackAudio(track);

    if (!ctx || !audio || !mixDestination.current) return;

    let source = mediaSources.current.get(track.id);

    if (!source) {
      try {
        source = ctx.createMediaElementSource(audio);
        source.connect(ctx.destination);
        mediaSources.current.set(track.id, source);
      } catch {
        notify("Could not prepare this track for mix recording.");
        return;
      }
    }

    try {
      source.connect(mixDestination.current);
    } catch {
      // It may already be connected to the recording destination.
    }
  }

  function removeTrack(id) {
    const audio = document.getElementById(`audio-${id}`);

    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }

    const source = mediaSources.current.get(id);

    if (source) {
      try {
        source.disconnect();
      } catch {}
      mediaSources.current.delete(id);
    }

    setTracks(current => {
      const track = current.find(item => item.id === id);
      if (track) URL.revokeObjectURL(track.url);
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

    const track = tracks.find(item => item.id === id);
    const audio = track && getTrackAudio(track);

    if (audio) audio.volume = (volume / 100) * (masterVolume / 100);
  }

  function changeMasterVolume(value) {
    setMasterVolume(value);

    tracks.forEach(track => {
      const audio = getTrackAudio(track);
      if (audio) audio.volume = (track.volume / 100) * (value / 100);
    });
  }

  function toggleTrack(track) {
    const audio = getTrackAudio(track);
    if (!audio) return;

    if (!audio.paused) {
      audio.pause();
      setPlayingId(null);
      return;
    }

    audio.volume = (track.volume / 100) * (masterVolume / 100);

    audio.play()
      .then(() => setPlayingId(track.id))
      .catch(() => notify("Could not play this audio file."));

    audio.onended = () => setPlayingId(null);
  }

  function playAllTracks() {
    if (!tracks.length) {
      notify("Import audio tracks first.");
      return;
    }

    tracks.forEach(track => {
      const audio = getTrackAudio(track);
      if (!audio) return;

      audio.volume = (track.volume / 100) * (masterVolume / 100);
      audio.currentTime = 0;
      audio.play().catch(() => notify("A track could not play."));
    });

    setPlayingId("all");
  }

  function stopAllTracks() {
    tracks.forEach(track => {
      const audio = getTrackAudio(track);
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
    });

    setPlayingId(null);
  }

  // RECORD THE COMBINED IMPORTED TRACKS

  async function startMixRecording() {
    if (!tracks.length) {
      notify("Import audio tracks before recording a mix.");
      return;
    }

    if (!window.MediaRecorder) {
      notify("Mix recording is not supported by this browser.");
      return;
    }

    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      if (!mixDestination.current) {
        mixDestination.current = ctx.createMediaStreamDestination();
      }

      tracks.forEach(connectTrackForMix);

      const stream = mixDestination.current.stream;
      const mimeTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus"
      ];

      const supportedType = mimeTypes.find(type =>
        MediaRecorder.isTypeSupported?.(type)
      );

      const mixRecorderInstance = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      mixChunks.current = [];

      mixRecorderInstance.ondataavailable = event => {
        if (event.data.size) mixChunks.current.push(event.data);
      };

      mixRecorderInstance.onstop = () => {
        const type = mixRecorderInstance.mimeType || "audio/webm";
        const blob = new Blob(mixChunks.current, { type });
        const url = URL.createObjectURL(blob);

        setMixUrl(old => {
          if (old) URL.revokeObjectURL(old);
          return url;
        });

        setMixFileName(
          `mican-${projectName.trim().replace(/[^a-z0-9-_]/gi, "-") || "mix"}.webm`
        );

        notify("Your combined mix is ready to download.");
      };

      mixRecorder.current = mixRecorderInstance;
      mixRecorderInstance.start();

      setIsMixRecording(true);
      playAllTracks();
      notify("Mix recording started. Your tracks are playing.");
    } catch (error) {
      notify("Could not start mix recording on this device.");
    }
  }

  function stopMixRecording() {
    const activeRecorder = mixRecorder.current;

    if (activeRecorder?.state === "recording") {
      activeRecorder.stop();
    }

    setIsMixRecording(false);
    stopAllTracks();
  }

  // PROJECT SETTINGS

  function saveProject() {
    const project = {
      name: projectName,
      bpm,
      pattern,
      masterVolume,
      updatedAt: new Date().toISOString(),
      trackNames: tracks.map(track => track.name)
    };

    try {
      localStorage.setItem("mican-studio-project", JSON.stringify(project));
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
        setMasterVolume(saved.masterVolume ?? 80);
        if (saved.pattern) setPattern(saved.pattern);
      }
    } catch {}
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }

      if (recorder.current?.state === "recording") {
        recorder.current.stop();
      }

      if (mixRecorder.current?.state === "recording") {
        mixRecorder.current.stop();
      }

      tracks.forEach(track => URL.revokeObjectURL(track.url));

      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      if (mixUrl) URL.revokeObjectURL(mixUrl);

      if (audioContext.current) audioContext.current.close();
    };
  }, []);

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon"><AudioLines size={25} /></div>
          <div><strong>MICAN</strong><span>MUSIC STUDIO</span></div>
        </div>

        <p className="side-label">WORKSPACE</p>

        {[
          ["studio", Disc3, "Studio"],
          ["beats", Drum, "Beat Maker"],
          ["record", Mic, "Voice Recording"],
          ["tracks", Waves, "My Tracks"]
        ].map(([id, Icon, label]) => (
          <button
            key={id}
            className={tab === id ? "nav active" : "nav"}
            onClick={() => setTab(id)}
          >
            <Icon /> {label}
          </button>
        ))}

        <div className="sidebar-bottom">
          <div className="offline"><span /> Studio workspace</div>
          <small>MICAN MUSIC STUDIO<br />Version 1.1.0</small>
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

        {tab === "studio" && (
          <>
            <section className="welcome">
              <div>
                <span className="eyebrow">CREATE SOMETHING GREAT</span>
                <h2>Your sound.<br /><em>Your studio.</em></h2>
                <p>Make beats, record your voice and build your next song.</p>
                <button className="primary-button" onClick={() => setTab("beats")}>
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
              <button className="tool-card purple" onClick={() => setTab("beats")}>
                <Drum /><strong>Beat Maker</strong><span>Create drum patterns and rhythms</span>
              </button>
              <button className="tool-card blue" onClick={() => setTab("record")}>
                <Mic /><strong>Voice Recording</strong><span>Record vocals with your microphone</span>
              </button>
              <button className="tool-card orange" onClick={() => fileInput.current?.click()}>
                <FolderOpen /><strong>Import Audio</strong><span>Add audio files to your project</span>
              </button>
              <button className="tool-card green" onClick={() => setTab("tracks")}>
                <Waves /><strong>Track Mixer</strong><span>Mix tracks and export your audio</span>
              </button>
            </div>
          </>
        )}

        {tab === "beats" && (
          <section className="panel sequencer-panel">
            <div className="panel-heading">
              <div><span className="eyebrow">MICAN RHYTHM ENGINE</span><h2>Beat Sequencer</h2></div>
              <span className="live-tag">● {isSequencing ? "PLAYING" : "READY"}</span>
            </div>

            <p className="muted">Build a 16-step drum pattern by tapping the squares.</p>

            <div className="sequencer-controls">
              {!isSequencing ? (
                <button className="primary-button" onClick={startSequence}><Play size={17} /> Play Beat</button>
              ) : (
                <button className="stop-button" onClick={stopSequence}><Square size={17} /> Stop Beat</button>
              )}
              <span className="sequence-tempo">TEMPO <strong>{bpm} BPM</strong></span>
            </div>

            <div className="sequencer">
              <div className="step-numbers">
                <div className="row-name">DRUM</div>
                {Array.from({ length: 16 }, (_, i) => (
                  <div key={i} className={currentStep === i ? "step-number current" : "step-number"}>{i + 1}</div>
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
                  {pattern[row.id].map((active, i) => (
                    <button
                      key={i}
                      className={[
                        "sequence-cell",
                        active ? "enabled" : "",
                        currentStep === i ? "playing-step" : "",
                        i % 4 === 0 ? "beat-start" : ""
                      ].join(" ")}
                      onClick={() => togglePatternStep(row.id, i)}
                      aria-label={`${row.label} step ${i + 1}`}
                    />
                  ))}
                </div>
              ))}
            </div>

            <div className="sequencer-actions">
              <button className="secondary-button" onClick={() => {
                stopSequence();
                setPattern({
                  KICK: Array(16).fill(false),
                  SNARE: Array(16).fill(false),
                  HIHAT: Array(16).fill(false),
                  PERC: Array(16).fill(false)
                });
              }}>Clear Pattern</button>
              <button className="secondary-button" onClick={() => {
                stopSequence();
                setPattern(defaultPattern);
              }}>Reset Pattern</button>
            </div>
            <div className="hint">16 STEPS · 4 DRUM CHANNELS · LIVE RHYTHM PLAYBACK</div>
          </section>
        )}

        {tab === "record" && (
          <section className="panel recording-panel">
            <div className="panel-heading">
              <div><span className="eyebrow">VOCAL BOOTH</span><h2>Voice Recording</h2></div>
              <Mic size={28} />
            </div>

            <div className="record-circle">
              <div className={recording ? "record-dot is-recording" : "record-dot"} />
            </div>

            <h3>{recording ? "Recording in progress" : "Ready to record?"}</h3>
            <p className="muted">Allow microphone access when your device asks.</p>

            {!recording ? (
              <button className="record-button" onClick={startRecording}><Mic size={19} /> Start Recording</button>
            ) : (
              <button className="stop-button" onClick={stopRecording}><Square size={17} /> Stop Recording</button>
            )}

            {recordedUrl && (
              <div className="record-result">
                <strong>Your recording is ready</strong>
                <audio controls src={recordedUrl} />
                <a className="download-button" href={recordedUrl} download="mican-vocal-recording.webm">
                  <Download size={17} /> Download recording
                </a>
              </div>
            )}
          </section>
        )}

        {tab === "tracks" && (
          <section className="panel">
            <div className="panel-heading">
              <div><span className="eyebrow">AUDIO WORKSPACE</span><h2>Track Mixer</h2></div>
              <button className="primary-button small" onClick={() => fileInput.current?.click()}>
                <Upload size={17} /> Import Audio
              </button>
            </div>

            {tracks.length > 0 && (
              <div className="mixer-master">
                <div className="mixer-actions">
                  <button className="primary-button" onClick={playAllTracks}><Play size={17} /> Play All</button>
                  <button className="stop-button" onClick={stopAllTracks}><Square size={17} /> Stop All</button>
                </div>

                <div className="master-volume">
                  <Volume2 size={19} />
                  <strong>MASTER VOLUME</strong>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={masterVolume}
                    onChange={event => changeMasterVolume(Number(event.target.value))}
                  />
                  <span>{masterVolume}%</span>
                </div>
              </div>
            )}

            {tracks.length > 0 && (
              <div className="mix-export">
                <div>
                  <span className="eyebrow">FINISHED MIX</span>
                  <h3>Record your combined tracks</h3>
                  <p className="muted">Records the imported tracks playing together.</p>
                </div>

                {!isMixRecording ? (
                  <button className="record-button" onClick={startMixRecording}>
                    <CircleDot size={18} /> Record Mix
                  </button>
                ) : (
                  <button className="stop-button" onClick={stopMixRecording}>
                    <Square size={17} /> Stop & Finish Mix
                  </button>
                )}

                {isMixRecording && (
                  <p className="recording-status">● MIX RECORDING IN PROGRESS</p>
                )}

                {mixUrl && !isMixRecording && (
                  <div className="record-result">
                    <strong>Your finished mix is ready</strong>
                    <audio controls src={mixUrl} />
                    <a className="download-button" href={mixUrl} download={mixFileName}>
                      <Download size={17} /> Download finished mix
                    </a>
                  </div>
                )}
              </div>
            )}

            {tracks.length === 0 ? (
              <div className="empty">
                <Headphones size={45} />
                <h3>No tracks yet</h3>
                <p>Import audio files to begin your mix.</p>
                <button className="primary-button" onClick={() => fileInput.current?.click()}>
                  <Plus size={17} /> Add audio track
                </button>
              </div>
            ) : (
              <div className="track-list">
                {tracks.map((track, index) => (
                  <div className="track" key={track.id}>
                    <div className="track-icon"><Music2 /></div>
                    <div className="track-info">
                      <strong>{track.name}</strong>
                      <span>Audio track {index + 1}</span>
                    </div>

                    <button className="icon-button" onClick={() => toggleTrack(track)} aria-label="Play or pause">
                      {playingId === track.id ? <Pause /> : <Play />}
                    </button>

                    <div className="volume-control">
                      <Volume2 size={16} />
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={track.volume}
                        onChange={event => changeVolume(track.id, Number(event.target.value))}
                      />
                      <span>{track.volume}%</span>
                    </div>

                    <button className="icon-button danger" onClick={() => removeTrack(track.id)} aria-label="Delete track">
                      <Trash2 />
                    </button>

                    <audio id={`audio-${track.id}`} src={track.url} preload="metadata" />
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

        <footer>MICAN MUSIC STUDIO <span>·</span> CREATE WITHOUT LIMITS</footer>
      </main>

      {message && <div className="toast">{message}</div>}
    </div>
  );
}
