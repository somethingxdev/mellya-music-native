import type { NativeTypes } from "@sveltenative/swiftui/native";

type Track = NativeTypes.PlaybackTrack;
function originalSource(track?: Track) {
  return track?.originalFile && /^\d+$/.test(track.originalFile)
    ? { url: `https://raw.githubusercontent.com/Hazzz895/FckCensorData/refs/heads/main/tracks/${track.originalFile}`, gain: 1 }
    : undefined;
}
const demo: Track[] = [
  { id: "demo-first", title: "First tone", artist: null, thumbnail: null, duration: 24 },
  { id: "demo-second", title: "Second tone", artist: null, thumbnail: null, duration: 24 },
];

export class PreviewPlayback {
  private tracks: Track[] = [];
  private index: number | null = null;
  private audio?: HTMLAudioElement;
  private remote = false;
  private youTube = false;
  private sources = new Map<string, { url: string; gain: number }>();
  private requested = new Set<string>();
  private failed = new Set<string>();
  private playing = false;
  private repeatQueue = false;
  private wantsPlayback = false;
  private prepared = false;
  private error: string | null = null;
  private position = 0;
  private heard = 0;
  private reported = false;

  constructor(private emit: (event: string, payload: unknown) => void) {}

  private snapshot(): NativeTypes.PlaybackState {
    const duration = this.audio?.duration;
    return {
      tracks: this.tracks, index: this.index, position: this.position, repeatQueue: this.repeatQueue,
      duration: duration && Number.isFinite(duration) ? duration : this.tracks[this.index ?? -1]?.duration ?? 0,
      playing: this.playing || (this.wantsPlayback && !this.audio), prepared: this.prepared, error: this.error,
    };
  }

  private changed() {
    this.emit("changed", this.snapshot());
  }

  private stop() {
    const audio = this.audio;
    this.audio = undefined;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    this.playing = this.wantsPlayback = this.prepared = false;
    this.error = null;
    this.position = this.heard = 0;
    this.reported = false;
  }

  private replace(tracks: Track[], remote = false) {
    this.stop();
    this.tracks = tracks;
    this.index = null;
    this.remote = remote;
    this.youTube = false;
    this.sources.clear();
    this.requested.clear();
    this.failed.clear();
  }

  private request(track: Track) {
    if (this.requested.has(track.id) || this.failed.has(track.id)) return;
    this.requested.add(track.id);
    this.emit("needSource", track);
  }

  private async resume(audio: HTMLAudioElement) {
    this.wantsPlayback = true;
    try {
      await audio.play();
      if (audio !== this.audio || !this.wantsPlayback) return;
      this.playing = true;
      this.error = null;
    } catch {
      if (audio !== this.audio || !this.wantsPlayback) return;
      this.playing = this.wantsPlayback = false;
      this.error = "Could not start audio. Tap Play to try again.";
    }
    this.changed();
  }

  private start(index: number) {
    const track = this.tracks[index];
    if (!track) return;
    this.stop();
    this.index = index;
    this.wantsPlayback = true;
    const source = this.sources.get(track.id) ?? (this.youTube ? originalSource(track) : undefined);
    if (this.remote && !source) {
      if (this.youTube) {
        this.error = "YouTube playback needs the iPhone app.";
        this.wantsPlayback = false;
        this.changed();
        return;
      }
      this.failed.delete(track.id);
      this.request(track);
      this.changed();
      return;
    }
    const audio = new Audio(source?.url ?? `/ios/MellyaMusic/Media/${track.id}.m4a`);
    this.audio = audio;
    audio.volume = Math.min(1, Math.max(0, source?.gain ?? 1));
    audio.ontimeupdate = () => {
      if (this.audio !== audio) return;
      const delta = audio.currentTime - this.position;
      if (!audio.seeking && this.playing && delta > 0 && delta <= 2) this.heard += delta;
      this.position = audio.currentTime;
      if (this.remote && !track.id.startsWith("demo-") && !this.reported && this.heard >= 30) {
        this.reported = true;
        this.emit("listened", track);
      }
      const next = this.tracks[index + 1];
      if (next && audio.duration - audio.currentTime <= 15) {
        this.prepared = !this.remote || this.sources.has(next.id);
        if (!this.prepared && !this.youTube) this.request(next);
      }
      this.emit("progress", { position: this.position, duration: this.snapshot().duration, prepared: this.prepared });
    };
    audio.onended = () => {
      if (this.audio !== audio) return;
      if (this.tracks[index + 1]) this.start(index + 1);
      else if (this.repeatQueue) this.start(0);
      else {
        this.playing = this.wantsPlayback = false;
        this.changed();
      }
    };
    audio.onerror = () => {
      if (this.audio !== audio) return;
      this.playing = this.wantsPlayback = false;
      this.error = "Could not play this track in the browser.";
      this.changed();
    };
    this.changed();
    void this.resume(audio);
  }

  call(method: string, args: unknown[]) {
    switch (method) {
      case "snapshot": return this.snapshot();
      case "enqueue": {
        const [track, next, youTube] = args as [Track, boolean, boolean];
        if (!this.remote) {
          for (const entry of this.tracks) this.sources.set(entry.id, { url: `/ios/MellyaMusic/Media/${entry.id}.m4a`, gain: 1 });
          this.remote = true;
          this.youTube = youTube;
        }
        this.tracks = [...this.tracks];
        this.tracks.splice(next ? (this.index ?? -1) + 1 : this.tracks.length, 0, track);
        this.index ??= 0;
        if (next) this.prepared = false;
        return this.changed();
      }
      case "toggleRepeat":
        this.repeatQueue = !this.repeatQueue;
        return this.changed();
      case "play": return this.start(Number(args[0]));
      case "next": return this.start((this.index ?? -1) + 1);
      case "previous":
        if (this.index === null) return;
        if (this.position > 3 || this.index === 0) return this.seek(0);
        return this.start(this.index - 1);
      case "seek": return this.seek(Number(args[0]));
      case "toggle":
        if (this.wantsPlayback) {
          this.wantsPlayback = this.playing = false;
          this.audio?.pause();
          this.changed();
        } else if (!this.audio || this.audio.ended || this.error) {
          this.start(this.index ?? 0);
        } else {
          void this.resume(this.audio);
        }
        return;
      case "clear":
      case "reset":
        this.replace(method === "reset" ? demo : []);
        return this.changed();
      case "playYouTube": {
        const [tracks, index] = args as [Track[], number];
        if (!originalSource(tracks[index])) throw new Error("YouTube playback needs the iPhone app. Use the demo tones in preview.");
        this.replace(tracks, true);
        this.youTube = true;
        return this.start(index);
      }
      case "setQueue": {
        const tracks = args[0] as Track[], index = Number(args[1]);
        if (!tracks[index]) throw new Error("Invalid queue index.");
        this.replace(tracks, true);
        this.sources.set(tracks[index].id, { url: String(args[2]), gain: Number(args[3]) });
        return this.start(index);
      }
      case "resolveSource":
      case "failSource": {
        const id = String(args[0]);
        if (!this.requested.delete(id) || this.index === null) return;
        const current = this.tracks[this.index].id === id && !this.audio;
        if (method === "resolveSource") {
          this.sources.set(id, { url: String(args[1]), gain: Number(args[2]) });
          if (current && this.wantsPlayback) return this.start(this.index);
          if (this.tracks[this.index + 1]?.id === id) this.prepared = true;
        } else {
          this.failed.add(id);
          if (current) {
            this.error = String(args[1]);
            this.wantsPlayback = false;
          }
        }
        return this.changed();
      }
      default: throw new Error(`Unknown playback command: ${method}`);
    }
  }

  private seek(seconds: number) {
    if (!this.audio || !Number.isFinite(seconds) || !Number.isFinite(this.audio.duration)) return;
    this.audio.currentTime = this.position = Math.min(this.audio.duration, Math.max(0, seconds));
    this.changed();
  }
}
