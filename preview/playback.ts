export interface PlaybackTrack {
  id: string;
  title: string;
  artist: string | null;
  duration: number;
  thumbnail?: string | null;
}

export interface PlaybackState {
  tracks: PlaybackTrack[];
  index: number | null;
  position: number;
  duration: number;
  playing: boolean;
  prepared: boolean;
  error: string | null;
}

const DEMO_TRACKS: PlaybackTrack[] = [
  { id: "demo-first", title: "First tone", artist: null, duration: 24 },
  { id: "demo-second", title: "Second tone", artist: null, duration: 24 },
];

export class PreviewPlayback {
  private tracks: PlaybackTrack[] = [...DEMO_TRACKS];
  private isRemoteQueue = false;
  private remoteSources = new Map<string, { url: string; gain: number; userAgent?: string }>();
  private requestedSourceIds = new Set<string>();
  private index: number | null = null;
  private position = 0;
  private duration = 0;
  private playing = false;
  private prepared = false;
  private error: string | null = null;

  private audio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gainNode: GainNode | null = null;
  private timer: number | null = null;
  private lastTick = 0;
  private emitEvent: (event: string, payload: unknown) => void;

  constructor(emitEvent: (event: string, payload: unknown) => void) {
    this.emitEvent = emitEvent;
  }

  call(method: string, args: unknown[]): unknown {
    switch (method) {
      case "snapshot":
        return this.snapshot();
      case "play":
        this.start(Number(args[0] ?? 0));
        return null;
      case "playRemote":
        this.setRemoteQueue(
          [args[0] as PlaybackTrack],
          0,
          String(args[1] ?? ""),
          Number(args[2] ?? 1),
          typeof args[3] === "string" ? args[3] : undefined,
        );
        return null;
      case "setQueue":
        this.setRemoteQueue(
          args[0] as PlaybackTrack[],
          Number(args[1] ?? 0),
          String(args[2] ?? ""),
          Number(args[3] ?? 1),
          typeof args[4] === "string" ? args[4] : undefined,
        );
        return null;
      case "resolveSource":
        this.resolveSource(
          String(args[0] ?? ""),
          String(args[1] ?? ""),
          Number(args[2] ?? 1),
          typeof args[3] === "string" ? args[3] : undefined,
        );
        return null;
      case "failSource":
        this.failSource(String(args[0] ?? ""), String(args[1] ?? "Track failed."));
        return null;
      case "toggle":
        this.toggle();
        return null;
      case "next":
        this.next();
        return null;
      case "previous":
        this.previous();
        return null;
      case "seek":
        this.seek(Number(args[0] ?? 0));
        return null;
      case "clear":
        this.replaceQueue([]);
        return null;
      case "reset":
        this.replaceQueue([...DEMO_TRACKS]);
        return null;
      default:
        return null;
    }
  }

  private snapshot(): PlaybackState {
    return {
      tracks: this.tracks,
      index: this.index,
      position: this.position,
      duration: this.duration,
      playing: this.playing,
      prepared: this.prepared,
      error: this.error,
    };
  }

  private publish() {
    this.emitEvent("changed", this.snapshot());
  }

  private stopMedia() {
    if (this.timer != null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.audio) {
      this.audio.pause();
      this.audio.src = "";
      this.audio = null;
    }
    if (this.osc) {
      try {
        this.osc.stop();
        this.osc.disconnect();
      } catch {
        // Ignore already stopped oscillator.
      }
      this.osc = null;
    }
    if (this.gainNode) {
      this.gainNode.disconnect();
      this.gainNode = null;
    }
  }

  private startDemoTone(trackId: string) {
    try {
      const AudioCtor = window.AudioContext;
      if (!AudioCtor) return;
      this.audioCtx ??= new AudioCtor();
      if (this.audioCtx.state === "suspended") {
        void this.audioCtx.resume();
      }
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = trackId === "demo-second" ? 587.33 : 440;
      gain.gain.value = 0.04;
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start();
      this.osc = osc;
      this.gainNode = gain;
    } catch {
      // Browser audio context blocked before gesture or unavailable.
    }
  }

  private startRemoteAudio(url: string, gain: number, userAgent?: string) {
    let playUrl = url;
    try {
      const parsed = new URL(url);
      if (parsed.hostname.endsWith(".googlevideo.com") || parsed.hostname === "googlevideo.com") {
        const params = new URLSearchParams({ url });
        if (userAgent) params.set("ua", userAgent);
        playUrl = `/__audio_proxy?${params.toString()}`;
      }
    } catch {
      // Keep original URL.
    }
    const audio = new Audio(playUrl);
    audio.volume = Math.min(1, Math.max(0, gain));
    audio.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        this.duration = audio.duration;
        this.publish();
      }
    });
    audio.addEventListener("ended", () => this.ended());
    audio.addEventListener("error", () => {
      this.error = "This track could not be played in the browser preview.";
      this.playing = false;
      this.stopMedia();
      this.publish();
    });
    this.audio = audio;
    void audio.play().catch(() => {
      // Keep UI state advancing if autoplay is blocked.
    });
  }

  private startTicker() {
    this.lastTick = performance.now();
    this.timer = window.setInterval(() => {
      if (!this.playing || this.index == null) return;
      const now = performance.now();
      const delta = (now - this.lastTick) / 1000;
      this.lastTick = now;

      if (this.audio && Number.isFinite(this.audio.currentTime) && !this.audio.paused) {
        this.position = this.audio.currentTime;
      } else {
        this.position += delta;
      }

      const nextIndex = this.index + 1;
      if (
        this.duration > 0 &&
        this.duration - this.position <= 15 &&
        !this.prepared &&
        nextIndex < this.tracks.length
      ) {
        const nextTrack = this.tracks[nextIndex];
        if (!this.isRemoteQueue || this.remoteSources.has(nextTrack.id)) {
          this.prepared = true;
        } else if (!this.requestedSourceIds.has(nextTrack.id)) {
          this.requestedSourceIds.add(nextTrack.id);
          this.emitEvent("needSource", nextTrack);
        }
      }

      if (this.duration > 0 && this.position >= this.duration) {
        this.ended();
        return;
      }
      this.publish();
    }, 250);
  }

  private start(index: number) {
    if (index < 0 || index >= this.tracks.length) return;
    this.stopMedia();
    this.index = index;
    this.position = 0;
    this.duration = this.tracks[index].duration || 24;
    this.prepared = false;
    this.error = null;

    const track = this.tracks[index];
    if (this.isRemoteQueue) {
      const source = this.remoteSources.get(track.id);
      if (!source) {
        this.playing = false;
        if (!this.requestedSourceIds.has(track.id)) {
          this.requestedSourceIds.add(track.id);
          this.emitEvent("needSource", track);
        }
        this.publish();
        return;
      }
      this.playing = true;
      this.startRemoteAudio(source.url, source.gain, source.userAgent);
    } else {
      this.playing = true;
      this.startDemoTone(track.id);
    }
    this.startTicker();
    this.publish();
  }

  private replaceQueue(tracks: PlaybackTrack[]) {
    this.stopMedia();
    this.tracks = tracks;
    this.isRemoteQueue = false;
    this.remoteSources.clear();
    this.requestedSourceIds.clear();
    this.index = null;
    this.position = 0;
    this.duration = 0;
    this.playing = false;
    this.prepared = false;
    this.error = null;
    this.publish();
  }

  private setRemoteQueue(
    tracks: PlaybackTrack[],
    startIndex: number,
    source: string,
    gain: number,
    userAgent?: string,
  ) {
    if (startIndex < 0 || startIndex >= tracks.length) return;
    this.stopMedia();
    this.tracks = tracks;
    this.isRemoteQueue = true;
    this.remoteSources.clear();
    this.requestedSourceIds.clear();
    this.remoteSources.set(tracks[startIndex].id, { url: source, gain, userAgent });
    this.start(startIndex);
  }

  private resolveSource(trackId: string, source: string, gain: number, userAgent?: string) {
    this.requestedSourceIds.delete(trackId);
    this.remoteSources.set(trackId, { url: source, gain, userAgent });
    if (this.index != null && this.tracks[this.index]?.id === trackId && !this.playing) {
      this.start(this.index);
      return;
    }
    if (this.index != null && this.tracks[this.index + 1]?.id === trackId) {
      this.prepared = true;
      this.publish();
    }
  }

  private failSource(trackId: string, message: string) {
    this.requestedSourceIds.delete(trackId);
    if (this.index != null && this.tracks[this.index]?.id === trackId) {
      this.error = message;
      this.playing = false;
      this.stopMedia();
      this.publish();
    }
  }

  private toggle() {
    if (this.playing) {
      this.playing = false;
      this.stopMedia();
      this.publish();
      return;
    }
    if (this.index == null) {
      this.start(0);
      return;
    }
    const track = this.tracks[this.index];
    if (!track) return;
    this.playing = true;
    if (this.isRemoteQueue) {
      const source = this.remoteSources.get(track.id);
      if (source) this.startRemoteAudio(source.url, source.gain, source.userAgent);
    } else {
      this.startDemoTone(track.id);
    }
    this.startTicker();
    this.publish();
  }

  private next() {
    const nextIndex = (this.index ?? -1) + 1;
    if (nextIndex >= 0 && nextIndex < this.tracks.length) {
      this.start(nextIndex);
    }
  }

  private previous() {
    if (this.index == null) return;
    if (this.position > 3 || this.index === 0) {
      this.seek(0);
    } else {
      this.start(this.index - 1);
    }
  }

  private seek(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    this.position = Math.max(0, Math.min(seconds, this.duration || seconds));
    if (this.audio && Number.isFinite(this.audio.duration)) {
      this.audio.currentTime = this.position;
    }
    this.publish();
  }

  private ended() {
    this.stopMedia();
    if (this.index != null && this.index + 1 < this.tracks.length) {
      this.start(this.index + 1);
    } else {
      this.playing = false;
      this.position = this.duration;
      this.publish();
    }
  }
}
