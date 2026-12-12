
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioLines, Music2, Mic, Disc3, Drum, FolderOpen, Play, Pause,
  Square, Plus, Save, Download, Trash2, Volume2, Headphones,
  Waves, CircleDot, ListMusic, ChevronRight
} from "lucide-react";
import {
  saveProject, getProjects, getProject, deleteProject,
  saveAudio, getProjectAudio, deleteAudio, createAudioUrl
} from "./storage";

const ROWS = ["KICK", "SNARE", "HIHAT", "PERC"];
const initialPattern = {
  KICK: [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
  SNARE: [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
  HIHAT: [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],
  PERC: [0,0,1,0,0,0,1,0,0,0,1,0,0,0,1,0]
};

const makeId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now()}-${Math.random().toString(16).slice(2)}`;

export default function App() {
  const [tab, setTab] = useState("studio");
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState("");
  const [projectName, setProjectName] = useState("My First Beat");
  const [bpm, setBpm] = useState(110);
  const [pattern, setPattern] = useState(initialPattern);
  const [tracks, setTracks] = useState([]);
  const [masterVolume, setMasterVolume] = useState(80);
  const [playing, setPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [recording, setRecording] = useState(false);
  const [mixRecording, setMixRecording] = useState(false);
  const [message, setMessage] = useState("Welcome to MICAN MUSIC STUDIO");
  const [busy, setBusy] = useState(false);

  const audioContext = useRef(null);
  const masterGain = useRef(null);
  const recordDestination = useRef(null);
  const mediaRecorder = useRef(null);
  const recorderChunks = useRef([]);
  const micStream = useRef(null);
  const sequenceTimer = useRef(null);
  const sequenceStep = useRef(0);
  const patternRef = useRef(pattern);
  const trackElements = useRef(new Map());
  const trackSources = useRef(new Map());
  const objectUrls = useRef([]);
  const fileInput = useRef(null);
  const projectRef = useRef(projectId);

  useEffect(() => { patternRef.current = pattern; }, [pattern]);
  useEffect(() => { projectRef.current = projectId; }, [projectId]);

  const notify = useCallback((text) => {
    setMessage(text);
  }, []);

  function getContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      notify("Audio is not supported on this device.");
      return null;
    }

    if (!audioContext.current) {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      const destination = ctx.createMediaStreamDestination();
      master.gain.value = masterVolume / 100;
      master.connect(ctx.destination);
      master.connect(destination);
      audioContext.current = ctx;
      masterGain.current = master;
      recordDestination.current = destination;
    }

    if (audioContext.current.state === "suspended") {
      audioContext.current.resume();
    }
    return audioContext.current;
  }

  useEffect(() => {
    if (masterGain.current) {
      masterGain.current.gain.value = masterVolume / 100;
    }
  }, [masterVolume]);

  function playSound(type) {
    const ctx = getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(masterGain.current);

    if (type === "kick") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.23);
      gain.gain.setValueAtTime(0.9, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.start(now);
      osc.stop(now + 0.35);
      return;
    }

    if (["snare", "hat", "perc"].includes(type)) {
      const duration = type === "hat" ? 0.09 : 0.18;
      const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      const noise = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const noiseGain = ctx.createGain();
      noise.buffer = buffer;
      filter.type = type === "hat" ? "highpass" : "bandpass";
      filter.frequency.value = type === "hat" ? 7000 : 1400;
      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(masterGain.current);
      noiseGain.gain.setValueAtTime(type === "snare" ? 0.45 : 0.28, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      noise.start(now);
      return;
    }
  }

  async function refreshProjects() {
    try {
      const list = await getProjects();
      setProjects(list.sort((a, b) =>
        new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
      ));
    } catch {
      notify("Could not read saved projects.");
    }
  }

  function clearTrackUrls() {
    objectUrls.current.forEach(url => URL.revokeObjectURL(url));
    objectUrls.current = [];
    trackSources.current.forEach(source => {
      try { source.disconnect(); } catch {}
    });
    trackSources.current.clear();
    trackElements.current.clear();
  }

  async function loadProject(id) {
    setBusy(true);
    try {
      const project = await getProject(id);
      if (!project) {
        notify("That project could not be found.");
        return;
      }

      clearTrackUrls();
      setProjectId(project.id);
      projectRef.current = project.id;
      setProjectName(project.name || "Untitled Project");
      setBpm(project.bpm || 110);
      setMasterVolume(project.masterVolume ?? 80);
      setPattern(project.pattern || initialPattern);

      const savedAudio = await getProjectAudio(project.id);
      const loadedTracks = savedAudio.map(item => {
        const url = createAudioUrl(item.blob);
        objectUrls.current.push(url);
        return {
          id: item.id,
          name: item.name,
          url,
          volume: item.volume ?? 80,
          audioId: item.id
        };
      });
      setTracks(loadedTracks);
      setTab("studio");
      notify(`Opened ${project.name || "project"}.`);
    } catch {
      notify("Could not open this project.");
    } finally {
      setBusy(false);
    }
  }

  async function createProject() {
    const project = await saveProject({
      id: makeId(),
      name: "New Music Project",
      bpm: 110,
      masterVolume: 80,
      pattern: initialPattern
    });
    await refreshProjects();
    await loadProject(project.id);
    notify("New project created.");
  }

  async function saveCurrentProject() {
    if (!projectId) {
      notify("Create a project first.");
      return;
    }
    try {
      await saveProject({
        id: projectId,
        name: projectName.trim() || "Untitled Project",
        bpm,
        masterVolume,
        pattern
      });
      await refreshProjects();
      notify("Project saved on this device.");
    } catch {
      notify("Project could not be saved. Check device storage.");
    }
  }

  async function removeProject(id) {
    if (!window.confirm("Delete this project and its saved audio?")) return;
    try {
      await deleteProject(id);
      if (id === projectId) {
        stopSequence();
        clearTrackUrls();
        setProjectId("");
        setTracks([]);
        setProjectName("My First Beat");
        setPattern(initialPattern);
      }
      await refreshProjects();
      notify("Project deleted.");
    } catch {
      notify("Could not delete the project.");
    }
  }

  useEffect(() => {
    refreshProjects().then(async () => {
      try {
        const list = await getProjects();
        if (list.length) {
          const recent = list.sort((a, b) =>
            new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
          )[0];
          await loadProject(recent.id);
        } else {
          await createProject();
        }
      } catch {
        notify("Storage is unavailable. Please reload the app.");
      }
    });
    return () => {
      if (sequenceTimer.current) clearInterval(sequenceTimer.current);
      if (micStream.current) micStream.current.getTracks().forEach(t => t.stop());
      clearTrackUrls();
      if (audioContext.current) audioContext.current.close();
    };
    // Initial startup only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleStep(row, index) {
    setPattern(old => ({
      ...old,
      [row]: old[row].map((value, i) => i === index ? (value ? 0 : 1) : value)
    }));
  }

  function stopSequence() {
    if (sequenceTimer.current) clearInterval(sequenceTimer.current);
    sequenceTimer.current = null;
    setPlaying(false);
    setCurrentStep(-1);
    sequenceStep.current = 0;
  }

  function startSequence() {
    if (playing) return;
    getContext();
    sequenceStep.current = 0;
    setPlaying(true);
    const tick = () => {
      const step = sequenceStep.current;
      setCurrentStep(step);
      const p = patternRef.current;
      ROWS.forEach(row => {
        if (p[row][step]) playSound(row.toLowerCase());
      });
      sequenceStep.current = (step + 1) % 16;
    };
    tick();
    sequenceTimer.current = window.setInterval(tick, 60000 / bpm / 4);
  }

  useEffect(() => {
  if (!playing) return;

  if (sequenceTimer.current) {
    clearInterval(sequenceTimer.current);
  }

  sequenceTimer.current = window.setInterval(() => {
    const step = sequenceStep.current;
    setCurrentStep(step);

    ROWS.forEach(row => {
      if (patternRef.current[row][step]) {
        playSound(row.toLowerCase());
      }
    });

    sequenceStep.current = (step + 1) % 16;
  }, 60000 / bpm / 4);

  return () => {
    if (sequenceTimer.current) {
      clearInterval(sequenceTimer.current);
      sequenceTimer.current = null;
    }
  };
}, [bpm]);

  async function importAudio(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!projectId || !files.length) return;

    setBusy(true);
    try {
      for (const file of files) {
        if (!file.type.startsWith("audio/")) continue;
        const saved = await saveAudio(projectId, file, { name: file.name });
        const url = createAudioUrl(saved.blob);
        objectUrls.current.push(url);
        setTracks(old => [...old, {
          id: saved.id,
          audioId: saved.id,
          name: saved.name,
          url,
          volume: 80
        }]);
      }
      await saveCurrentProject();
      notify("Audio imported and stored offline.");
    } catch {
      notify("Import failed. Your device may be low on storage.");
    } finally {
      setBusy(false);
    }
  }

  function getTrackSource(track) {
    const ctx = getContext();
    const audio = trackElements.current.get(track.id);
    if (!ctx || !audio) return null;

    if (!trackSources.current.has(track.id)) {
      const source = ctx.createMediaElementSource(audio);
      const gain = ctx.createGain();
      gain.gain.value = track.volume / 100;
      source.connect(gain);
      gain.connect(masterGain.current);
      trackSources.current.set(track.id, { source, gain });
    }
    return trackSources.current.get(track.id);
  }

  function playTrack(track) {
    const audio = trackElements.current.get(track.id);
    if (!audio) return;
    getTrackSource(track);
    audio.volume = 1;
    audio.play().catch(() => notify("Could not play this audio."));
  }

  function setTrackVolume(track, value) {
    setTracks(old => old.map(item =>
      item.id === track.id ? { ...item, volume: value } : item
    ));
    const nodes = trackSources.current.get(track.id);
    if (nodes) nodes.gain.gain.value = value / 100;
  }

  async function removeTrack(track) {
    const audio = trackElements.current.get(track.id);
    if (audio) audio.pause();
    const nodes = trackSources.current.get(track.id);
    if (nodes) {
      try { nodes.source.disconnect(); nodes.gain.disconnect(); } catch {}
      trackSources.current.delete(track.id);
    }
    try { await deleteAudio(track.audioId); } catch {}
    setTracks(old => old.filter(item => item.id !== track.id));
    const index = objectUrls.current.indexOf(track.url);
    if (index >= 0) {
      URL.revokeObjectURL(track.url);
      objectUrls.current.splice(index, 1);
    }
    notify("Track removed.");
  }

  async function startVoiceRecording() {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        notify("Microphone recording is not supported here.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStream.current = stream;
      recorderChunks.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorder.current = recorder;

      recorder.ondataavailable = event => {
        if (event.data?.size) recorderChunks.current.push(event.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(recorderChunks.current, {
          type: recorder.mimeType || "audio/webm"
        });
        stream.getTracks().forEach(track => track.stop());
        micStream.current = null;
        try {
          const saved = await saveAudio(projectRef.current, blob, {
            name: `Voice recording ${new Date().toLocaleString()}`
          });
          const url = createAudioUrl(blob);
          objectUrls.current.push(url);
          setTracks(old => [...old, {
            id: saved.id,
            audioId: saved.id,
            name: saved.name,
            url,
            volume: 80
          }]);
          notify("Recording saved offline in this project.");
        } catch {
          notify("Recording finished, but could not be saved.");
        }
      };

      recorder.start();
      setRecording(true);
      notify("Recording started. Speak into your microphone.");
    } catch {
      notify("Microphone permission was denied or unavailable.");
    }
  }

  function stopVoiceRecording() {
    if (mediaRecorder.current?.state === "recording") {
      mediaRecorder.current.stop();
    }
    setRecording(false);
  }

  function startMixRecording() {
    if (!tracks.length) {
      notify("Import or record audio tracks first.");
      return;
    }
    if (!window.MediaRecorder) {
      notify("Mix recording is not supported on this device.");
      return;
    }

    try {
      const ctx = getContext();
      const stream = recordDestination.current.stream;
      const types = ["audio/webm;codecs=opus", "audio/webm"];
      const mimeType = types.find(type => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorderChunks.current = [];
      recorder.ondataavailable = event => {
        if (event.data?.size) recorderChunks.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recorderChunks.current, {
          type: recorder.mimeType || "audio/webm"
        });
        const url = URL.createObjectURL(blob);
        objectUrls.current.push(url);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${projectName.replace(/[^a-z0-9-_]/gi, "-") || "mican-mix"}.webm`;
        link.click();
        notify("Mix exported. Check your Downloads folder.");
      };

      mediaRecorder.current = recorder;
      recorder.start();
      setMixRecording(true);
      tracks.forEach(playTrack);
      if (!playing) startSequence();
      notify("Mix recording started. Play your tracks and beat.");
    } catch {
      notify("Could not start mix recording on this device.");
    }
  }

  function stopMix() {
    if (mediaRecorder.current?.state === "recording") {
      mediaRecorder.current.stop();
    }
    setMixRecording(false);
    stopSequence();
    tracks.forEach(track => {
      const audio = trackElements.current.get(track.id);
      if (audio) audio.pause();
    });
  }

  const hasProject = Boolean(projectId);

  return (
    <div className="studio-app">
      <header className="mobile-brand">
        <div className="brand-mark"><AudioLines size={24} /></div>
        <div><strong>MICAN</strong><span>MUSIC STUDIO</span></div>
        <span className="offline-pill">OFFLINE READY</span>
      </header>

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><AudioLines size={25} /></div>
          <div><strong>MICAN</strong><span>MUSIC STUDIO</span></div>
        </div>
        <p className="nav-label">WORKSPACE</p>
        {[
          ["studio", Disc3, "Studio"],
          ["beats", Drum, "Beat Maker"],
          ["record", Mic, "Voice Recording"],
          ["tracks", Waves, "Track Mixer"],
          ["projects", FolderOpen, "My Projects"]
        ].map(([id, Icon, label]) => (
          <button key={id} className={`nav-item ${tab === id ? "active" : ""}`}
            onClick={() => setTab(id)}>
            <Icon size={19} /> {label}
          </button>
        ))}
        <div className="sidebar-bottom">
          <span className="green-dot" /> Your studio works offline
          <small>MICAN MUSIC STUDIO · 2.0</small>
        </div>
      </aside>

      <main className="main-content">
        <div className="topbar">
          <div>
            <span className="eyebrow">YOUR CREATIVE SPACE</span>
            <h1>{tab === "beats" ? "Beat Maker" : tab === "record" ? "Voice Recording" : tab === "tracks" ? "Track Mixer" : tab === "projects" ? "My Projects" : "Music Studio"}</h1>
          </div>
          <button className="save-button" onClick={saveCurrentProject} disabled={!hasProject || busy}>
            <Save size={17} /> Save Project
          </button>
        </div>

        <section className="project-strip">
          <div className="project-name">
            <label>ACTIVE PROJECT</label>
            <input value={projectName} onChange={e => setProjectName(e.target.value)} />
          </div>
          <div className="tempo-control">
            <label>BPM</label>
            <strong>{bpm}</strong>
            <input type="range" min="60" max="200" value={bpm}
              onChange={e => setBpm(Number(e.target.value))} />
          </div>
        </section>

        {tab === "studio" && (
          <>
            <section className="hero">
              <div>
                <span className="eyebrow">MAKE YOUR NEXT SOUND</span>
                <h2>Your sound.<br /><em>Your studio.</em></h2>
                <p>Create beats, record vocals and build songs — right on your phone.</p>
                <button className="primary-button" onClick={() => setTab("beats")}>
                  <Plus size={18} /> Start creating
                </button>
              </div>
              <div className="hero-graphic"><AudioLines size={120} /><span>MICAN<br />STUDIO</span></div>
            </section>

            <h2 className="section-title">Studio tools</h2>
            <div className="tool-grid">
              <button className="tool-card purple" onClick={() => setTab("beats")}><Drum /><b>Beat Maker</b><span>Build drum rhythms and patterns</span></button>
              <button className="tool-card blue" onClick={() => setTab("record")}><Mic /><b>Voice Recording</b><span>Record vocals on your device</span></button>
              <button className="tool-card orange" onClick={() => fileInput.current?.click()}><FolderOpen /><b>Import Audio</b><span>Add audio files to your project</span></button>
              <button className="tool-card green" onClick={() => setTab("tracks")}><Waves /><b>Track Mixer</b><span>Control and combine audio</span></button>
            </div>
            <section className="quick-status">
              <div><span className="status-icon"><ListMusic /></span><div><b>{tracks.length} audio tracks</b><small>Saved in this project</small></div></div>
              <button className="text-button" onClick={() => setTab("tracks")}>Open mixer <ChevronRight size={16} /></button>
            </section>
          </>
        )}

        {tab === "beats" && (
          <section className="panel">
            <div className="panel-heading"><div><span className="eyebrow">MICAN RHYTHM ENGINE</span><h2>16-Step Beat Sequencer</h2></div><span className="ready-tag">{playing ? "● PLAYING" : "● READY"}</span></div>
            <p className="muted">Tap each square to switch a drum sound on or off.</p>
            <div className="sequencer-controls">
              {!playing ? <button className="primary-button" onClick={startSequence}><Play size={17} /> Play Beat</button> : <button className="stop-button" onClick={stopSequence}><Square size={17} /> Stop</button>}
              <span>Tempo <b>{bpm} BPM</b></span>
            </div>
            <div className="sequencer">
              <div className="step-row step-head"><span>DRUM</span>{Array.from({length:16},(_,i)=><span key={i} className={currentStep===i?"current":""}>{i+1}</span>)}</div>
              {ROWS.map(row => <div className="step-row" key={row}>
                <strong>{row}</strong>
                {pattern[row].map((active,i)=><button key={i}
                  aria-label={`${row} step ${i+1}`}
                  onClick={()=>toggleStep(row,i)}
                  className={`step ${active?"on":""} ${currentStep===i?"now":""} ${i%4===0?"beat-start":""}`} />)}
              </div>)}
            </div>
            <div className="pad-grid">
              {[["KICK","kick"],["SNARE","snare"],["HI-HAT","hat"],["PERC","perc"]].map(([name,type],i)=>
                <button key={type} className={`sound-pad pad-${i}`} onClick={()=>playSound(type)}>
                  <span>PAD 0{i+1}</span><AudioLines size={25}/><b>{name}</b>
                </button>
              )}
            </div>
            <div className="master-control"><Volume2 size={18}/><label>Master volume</label><input type="range" min="0" max="100" value={masterVolume} onChange={e=>setMasterVolume(Number(e.target.value))}/><b>{masterVolume}%</b></div>
            <button className="secondary-button" onClick={saveCurrentProject}><Save size={16}/> Save beat pattern</button>
          </section>
        )}

        {tab === "record" && (
          <section className="panel recording-panel">
            <span className="eyebrow">VOCAL BOOTH</span>
            <h2>Voice Recording</h2>
            <p className="muted">Record audio with your phone microphone. Recordings are saved in this project.</p>
            <div className={`record-orb ${recording?"recording":""}`}><div /></div>
            <h3>{recording ? "Recording in progress" : "Ready when you are"}</h3>
            {!recording ? <button className="record-button" onClick={startVoiceRecording}><CircleDot size={19}/> Start Recording</button> : <button className="stop-button" onClick={stopVoiceRecording}><Square size={17}/> Stop & Save</button>}
            <div className="record-tip"><Mic size={17}/> Allow microphone access when your phone asks.</div>
            <button className="secondary-button" onClick={()=>setTab("tracks")}>View saved recordings</button>
          </section>
        )}

        {tab === "tracks" && (
          <section className="panel">
            <div className="panel-heading"><div><span className="eyebrow">YOUR AUDIO WORKSPACE</span><h2>Track Mixer</h2></div><button className="primary-button" onClick={()=>fileInput.current?.click()}><Plus size={17}/> Import</button></div>
            <div className="master-control"><Volume2 size={18}/><label>Master volume</label><input type="range" min="0" max="100" value={masterVolume} onChange={e=>setMasterVolume(Number(e.target.value))}/><b>{masterVolume}%</b></div>
            <div className="mixer-actions">
              {!mixRecording ? <button className="record-button" onClick={startMixRecording}><CircleDot size={17}/> Record Mix</button> : <button className="stop-button" onClick={stopMix}><Square size={17}/> Stop & Export Mix</button>}
              <button className="secondary-button" onClick={()=>tracks.forEach(playTrack)}><Play size={16}/> Play all tracks</button>
              <button className="secondary-button" onClick={()=>tracks.forEach(t=>trackElements.current.get(t.id)?.pause())}><Square size={16}/> Stop tracks</button>
            </div>
            {mixRecording && <p className="recording-status">● MIX RECORDING — press Stop & Export Mix when finished.</p>}
            {tracks.length === 0 ? <div className="empty-state"><Headphones size={45}/><h3>No audio tracks yet</h3><p>Import audio or record your voice to start.</p><button className="primary-button" onClick={()=>fileInput.current?.click()}><Plus size={17}/> Add audio</button></div> :
              <div className="track-list">{tracks.map((track,index)=><div className="track-card" key={track.id}>
                <div className="track-icon"><Music2 size={20}/></div>
                <div className="track-info"><b>{track.name}</b><small>Track {index+1} · Stored offline</small></div>
                <button className="icon-button" onClick={()=>playTrack(track)} aria-label="Play track"><Play size={17}/></button>
                <div className="track-volume"><Volume2 size={15}/><input aria-label="Track volume" type="range" min="0" max="100" value={track.volume} onChange={e=>setTrackVolume(track,Number(e.target.value))}/><small>{track.volume}%</small></div>
                <button className="icon-button danger" onClick={()=>removeTrack(track)} aria-label="Delete track"><Trash2 size={17}/></button>
                <audio ref={el=>{if(el) trackElements.current.set(track.id,el); else trackElements.current.delete(track.id);}} src={track.url} preload="metadata"/>
              </div>)}</div>
            }
          </section>
        )}

        {tab === "projects" && (
          <section className="panel">
            <div className="panel-heading"><div><span className="eyebrow">LOCAL PROJECT LIBRARY</span><h2>My Projects</h2></div><button className="primary-button" onClick={createProject}><Plus size={17}/> New Project</button></div>
            <p className="muted">Your projects and saved audio are stored on this device.</p>
            <div className="project-list">{projects.map(project=><div className="project-card" key={project.id}>
              <div className="project-icon"><Music2/></div>
              <div className="project-info"><b>{project.name}</b><small>{project.bpm || 110} BPM · Updated {new Date(project.updatedAt || Date.now()).toLocaleDateString()}</small></div>
              <button className="secondary-button" onClick={()=>loadProject(project.id)} disabled={busy}>Open</button>
              <button className="icon-button danger" onClick={()=>removeProject(project.id)} aria-label="Delete project"><Trash2 size={17}/></button>
            </div>)}</div>
          </section>
        )}

        <input ref={fileInput} type="file" accept="audio/*" multiple hidden onChange={importAudio}/>
        <footer>MICAN MUSIC STUDIO <span>·</span> YOUR SOUND, YOUR SPACE</footer>
        <div className="toast" role="status">{message}</div>
      </main>
    </div>
  );
}
