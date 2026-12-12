
import React, { useEffect, useRef, useState } from "react";
import {
  AudioLines, Upload, Play, Pause, Square, Trash2, Volume2,
  SlidersHorizontal, Download, Waves, RotateCcw
} from "lucide-react";
import "./advanced-mixer.css";

const makeId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now()}-${Math.random().toString(16).slice(2)}`;

export default function AdvancedMixer() {
  const [open, setOpen] = useState(false);
  const [tracks, setTracks] = useState([]);
  const [master, setMaster] = useState(80);
  const [bass, setBass] = useState(0);
  const [mid, setMid] = useState(0);
  const [treble, setTreble] = useState(0);
  const [reverb, setReverb] = useState(0);
  const [delay, setDelay] = useState(0);
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState("Import audio to start mixing.");
  const [playing, setPlaying] = useState(false);

  const inputRef = useRef(null);
  const audioElements = useRef(new Map());
  const nodes = useRef(new Map());
  const context = useRef(null);
  const masterGain = useRef(null);
  const lowFilter = useRef(null);
  const midFilter = useRef(null);
  const highFilter = useRef(null);
  const reverbNode = useRef(null);
  const reverbWet = useRef(null);
  const delayNode = useRef(null);
  const delayWet = useRef(null);
  const delayFeedback = useRef(null);
  const recordDestination = useRef(null);
  const recorder = useRef(null);
  const chunks = useRef([]);
  const urls = useRef([]);

  function createImpulse(ctx) {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.4);
      }
    }
    return buffer;
  }

  function getContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      setMessage("Audio is not supported by this browser.");
      return null;
    }

    if (!context.current) {
      const ctx = new AudioContextClass();
      const masterNode = ctx.createGain();
      const destination = ctx.createMediaStreamDestination();

      const low = ctx.createBiquadFilter();
      low.type = "lowshelf";
      low.frequency.value = 250;

      const middle = ctx.createBiquadFilter();
      middle.type = "peaking";
      middle.frequency.value = 1000;
      middle.Q.value = 0.8;

      const high = ctx.createBiquadFilter();
      high.type = "highshelf";
      high.frequency.value = 5000;

      const convolver = ctx.createConvolver();
      convolver.buffer = createImpulse(ctx);
      const reverbLevel = ctx.createGain();
      reverbLevel.gain.value = 0;

      const delayLine = ctx.createDelay(2);
      delayLine.delayTime.value = 0.28;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.25;
      const delayLevel = ctx.createGain();
      delayLevel.gain.value = 0;

      low.connect(middle);
      middle.connect(high);
      high.connect(masterNode);
      high.connect(convolver);
      convolver.connect(reverbLevel);
      reverbLevel.connect(masterNode);

      high.connect(delayLine);
      delayLine.connect(delayLevel);
      delayLevel.connect(masterNode);
      delayLine.connect(feedback);
      feedback.connect(delayLine);

      masterNode.gain.value = master / 100;
      masterNode.connect(ctx.destination);
      masterNode.connect(destination);

      context.current = ctx;
      masterGain.current = masterNode;
      lowFilter.current = low;
      midFilter.current = middle;
      highFilter.current = high;
      reverbNode.current = convolver;
      reverbWet.current = reverbLevel;
      delayNode.current = delayLine;
      delayWet.current = delayLevel;
      delayFeedback.current = feedback;
      recordDestination.current = destination;

      applyEffects();
    }

    if (context.current.state === "suspended") {
      context.current.resume();
    }
    return context.current;
  }

  function applyEffects() {
    if (!context.current) return;
    const now = context.current.currentTime;
    masterGain.current.gain.setTargetAtTime(master / 100, now, 0.03);
    lowFilter.current.gain.setTargetAtTime(bass, now, 0.03);
    midFilter.current.gain.setTargetAtTime(mid, now, 0.03);
    highFilter.current.gain.setTargetAtTime(treble, now, 0.03);
    reverbWet.current.gain.setTargetAtTime(reverb / 100 * 0.55, now, 0.03);
    delayWet.current.gain.setTargetAtTime(delay / 100 * 0.45, now, 0.03);
    delayFeedback.current.gain.setTargetAtTime(
      0.12 + delay / 100 * 0.42, now, 0.03
    );
  }

  useEffect(() => {
    applyEffects();
  }, [master, bass, mid, treble, reverb, delay]);

  function addFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    const audioFiles = files.filter(file => file.type.startsWith("audio/"));

    if (!audioFiles.length) {
      setMessage("Please select audio files.");
      return;
    }

    const added = audioFiles.map(file => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return {
        id: makeId(),
        name: file.name,
        url,
        volume: 80,
        pan: 0
      };
    });

    setTracks(old => [...old, ...added]);
    setMessage(`${added.length} audio track(s) added.`);
  }

  function connectTrack(track) {
    if (nodes.current.has(track.id)) return nodes.current.get(track.id);

    const ctx = getContext();
    const element = audioElements.current.get(track.id);
    if (!ctx || !element) return null;

    try {
      const source = ctx.createMediaElementSource(element);
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();

      gain.gain.value = track.volume / 100;
      panner.pan.value = track.pan;

      source.connect(gain);
      gain.connect(panner);
      panner.connect(lowFilter.current);

      const graph = { source, gain, panner };
      nodes.current.set(track.id, graph);
      return graph;
    } catch {
      setMessage("Could not connect this track to the mixer.");
      return null;
    }
  }

  async function playTrack(track) {
    const element = audioElements.current.get(track.id);
    if (!element) return;

    const graph = connectTrack(track);
    if (!graph) return;

    try {
      await element.play();
      setPlaying(true);
      setMessage(`Playing ${track.name}`);
    } catch {
      setMessage("Playback could not start. Tap Play again.");
    }
  }

  function pauseTrack(track) {
    audioElements.current.get(track.id)?.pause();
    const allPaused = tracks.every(item => {
      if (item.id === track.id) return true;
      const audio = audioElements.current.get(item.id);
      return !audio || audio.paused;
    });
    if (allPaused) setPlaying(false);
  }

  function playAll() {
    if (!tracks.length) {
      setMessage("Import audio tracks first.");
      return;
    }
    tracks.forEach(track => playTrack(track));
  }

  function pauseAll() {
    tracks.forEach(track => audioElements.current.get(track.id)?.pause());
    setPlaying(false);
    setMessage("Playback paused.");
  }

  function updateTrack(id, field, value) {
    setTracks(old => old.map(track =>
      track.id === id ? { ...track, [field]: value } : track
    ));

    const graph = nodes.current.get(id);
    if (!graph) return;

    if (field === "volume") graph.gain.gain.value = value / 100;
    if (field === "pan") graph.panner.pan.value = value;
  }

  function removeTrack(track) {
    const element = audioElements.current.get(track.id);
    if (element) {
      element.pause();
      element.removeAttribute("src");
      element.load();
    }

    const graph = nodes.current.get(track.id);
    if (graph) {
      try {
        graph.source.disconnect();
        graph.gain.disconnect();
        graph.panner.disconnect();
      } catch {}
      nodes.current.delete(track.id);
    }

    audioElements.current.delete(track.id);
    URL.revokeObjectURL(track.url);
    urls.current = urls.current.filter(url => url !== track.url);
    setTracks(old => old.filter(item => item.id !== track.id));
    setMessage("Track removed from this mixer.");
  }

  function startRecording() {
    if (!tracks.length) {
      setMessage("Add audio tracks before recording a mix.");
      return;
    }
    if (!window.MediaRecorder) {
      setMessage("Mix recording is not supported on this browser.");
      return;
    }

    try {
      getContext();
      const stream = recordDestination.current.stream;
      const types = ["audio/webm;codecs=opus", "audio/webm"];
      const mime = types.find(type => MediaRecorder.isTypeSupported(type));
      const mediaRecorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);

      chunks.current = [];
      mediaRecorder.ondataavailable = event => {
        if (event.data?.size) chunks.current.push(event.data);
      };
      mediaRecorder.onstop = () => {
        const blob = new Blob(chunks.current, {
          type: mediaRecorder.mimeType || "audio/webm"
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "mican-advanced-mix.webm";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
        setMessage("Mix exported to your Downloads.");
      };

      recorder.current = mediaRecorder;
      mediaRecorder.start();
      setRecording(true);
      playAll();
      setMessage("Recording your mixer output. Press Stop & Export when finished.");
    } catch {
      setMessage("Could not start mix recording.");
    }
  }

  function stopRecording() {
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
    }
    setRecording(false);
    pauseAll();
  }

  function resetEffects() {
    setBass(0);
    setMid(0);
    setTreble(0);
    setReverb(0);
    setDelay(0);
    setMaster(80);
    setMessage("Mixer effects reset.");
  }

  useEffect(() => () => {
    if (recorder.current?.state === "recording") recorder.current.stop();
    nodes.current.forEach(graph => {
      try {
        graph.source.disconnect();
        graph.gain.disconnect();
        graph.panner.disconnect();
      } catch {}
    });
    urls.current.forEach(url => URL.revokeObjectURL(url));
    if (context.current) context.current.close();
  }, []);

  return (
    <>
      <button className="advanced-mixer-launcher" onClick={() => setOpen(true)}>
        <SlidersHorizontal size={18} /> Advanced Mixer
      </button>

      {open && (
        <div className="mixer-overlay">
          <div className="mixer-window">
            <header className="mixer-header">
              <div className="mixer-brand">
                <span><AudioLines size={23} /></span>
                <div>
                  <strong>MICAN ADVANCED MIXER</strong>
                  <small>EQ · EFFECTS · STEREO CONTROL</small>
                </div>
              </div>
              <button className="mixer-close" onClick={() => {
                pauseAll();
                setOpen(false);
              }}>Close ×</button>
            </header>

            <section className="mixer-master">
              <div>
                <span className="mixer-eyebrow">MASTER OUTPUT</span>
                <h2>Studio Control Room</h2>
                <p>Control the overall sound of your mix.</p>
              </div>
              <div className="master-volume-control">
                <Volume2 size={20} />
                <input
                  aria-label="Master volume"
                  type="range"
                  min="0"
                  max="100"
                  value={master}
                  onChange={e => setMaster(Number(e.target.value))}
                />
                <b>{master}%</b>
              </div>
            </section>

            <section className="mixer-panel">
              <div className="mixer-panel-heading">
                <div>
                  <span className="mixer-eyebrow">TRACK MANAGEMENT</span>
                  <h2>Audio Tracks</h2>
                </div>
                <button className="mixer-import" onClick={() => inputRef.current?.click()}>
                  <Upload size={16} /> Import Audio
                </button>
              </div>

              <div className="mixer-transport">
                <button onClick={playAll}><Play size={16} /> Play All</button>
                <button onClick={pauseAll}><Pause size={16} /> Pause All</button>
                {!recording ? (
                  <button className="mixer-record" onClick={startRecording}>
                    <span /> Record Mix
                  </button>
                ) : (
                  <button className="mixer-stop" onClick={stopRecording}>
                    <Square size={15} /> Stop & Export
                  </button>
                )}
              </div>

              {tracks.length === 0 ? (
                <div className="mixer-empty">
                  <Waves size={38} />
                  <strong>Your mixer is empty</strong>
                  <span>Import audio files to create a mix.</span>
                </div>
              ) : (
                <div className="advanced-track-list">
                  {tracks.map((track, index) => (
                    <div className="advanced-track" key={track.id}>
                      <div className="advanced-track-title">
                        <span className="track-number">{String(index + 1).padStart(2, "0")}</span>
                        <div>
                          <strong>{track.name}</strong>
                          <small>Audio channel {index + 1}</small>
                        </div>
                      </div>
                      <div className="track-control-row">
                        <label>
                          <Volume2 size={14} /> Volume
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={track.volume}
                            onChange={e => updateTrack(track.id, "volume", Number(e.target.value))}
                          />
                          <small>{track.volume}%</small>
                        </label>
                        <label>
                          Pan
                          <input
                            type="range"
                            min="-1"
                            max="1"
                            step="0.05"
                            value={track.pan}
                            onChange={e => updateTrack(track.id, "pan", Number(e.target.value))}
                          />
                          <small>{track.pan === 0 ? "C" : track.pan < 0 ? "L" : "R"}</small>
                        </label>
                      </div>
                      <div className="advanced-track-actions">
                        <button onClick={() => playTrack(track)} aria-label="Play track">
                          <Play size={15} />
                        </button>
                        <button onClick={() => pauseTrack(track)} aria-label="Pause track">
                          <Pause size={15} />
                        </button>
                        <button className="remove-track" onClick={() => removeTrack(track)} aria-label="Remove track">
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <audio
                        ref={element => {
                          if (element) audioElements.current.set(track.id, element);
                          else audioElements.current.delete(track.id);
                        }}
                        src={track.url}
                        preload="metadata"
                        onEnded={() => {
                          const allEnded = tracks.every(item => {
                            const audio = audioElements.current.get(item.id);
                            return !audio || audio.ended || audio.paused;
                          });
                          if (allEnded) setPlaying(false);
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="mixer-panel">
              <div className="mixer-panel-heading">
                <div>
                  <span className="mixer-eyebrow">TONE SHAPING</span>
                  <h2><SlidersHorizontal size={20} /> Three-Band Equalizer</h2>
                </div>
                <button className="mixer-reset" onClick={resetEffects}>
                  <RotateCcw size={14} /> Reset
                </button>
              </div>
              <div className="mixer-effect-grid">
                {[
                  ["Bass", bass, setBass],
                  ["Mid", mid, setMid],
                  ["Treble", treble, setTreble]
                ].map(([name, value, setter]) => (
                  <div className="effect-control" key={name}>
                    <strong>{name}</strong>
                    <b>{value > 0 ? `+${value}` : value} dB</b>
                    <input
                      aria-label={`${name} equalizer`}
                      type="range"
                      min="-18"
                      max="18"
                      value={value}
                      onChange={e => setter(Number(e.target.value))}
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="mixer-panel">
              <div className="mixer-panel-heading">
                <div>
                  <span className="mixer-eyebrow">SPACE & TIME</span>
                  <h2><Waves size={20} /> Audio Effects</h2>
                </div>
              </div>
              <div className="mixer-effect-grid">
                <div className="effect-control">
                  <strong>Reverb</strong>
                  <b>{reverb}%</b>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={reverb}
                    onChange={e => setReverb(Number(e.target.value))}
                  />
                  <small>Adds room ambience to the mix.</small>
                </div>
                <div className="effect-control">
                  <strong>Delay</strong>
                  <b>{delay}%</b>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={delay}
                    onChange={e => setDelay(Number(e.target.value))}
                  />
                  <small>Adds repeating echoes to the mix.</small>
                </div>
              </div>
            </section>

            <footer className="mixer-footer">
              <span className="mixer-live-dot" />
              {message}
              <small>MICAN MUSIC STUDIO</small>
            </footer>

            <input
              ref={inputRef}
              type="file"
              accept="audio/*"
              multiple
              hidden
              onChange={addFiles}
            />
          </div>
        </div>
      )}
    </>
  );
}
