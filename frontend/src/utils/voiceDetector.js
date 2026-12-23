// Nearby-speech detector for proctored exams (Stage 4 assessment and company hiring exams).
//
// Speech vs. noise:
//  - loudness is measured in dBFS from the waveform, not from the byte spectrum (which a silent
//    room with microphone auto-gain still fills with noise);
//  - it must be well above the room's own noise floor AND above an absolute level, so far-away
//    talking, or an AC / fan / motor at a distance, does not count;
//  - speech rises and falls with syllables, 3-8 times a second - a motor, fan or AC hum is steady,
//    so the voice-band level must also fluctuate;
//  - it must last: most of a ~1.5 s window has to look like nearby speech.
//
// startVoiceDetector(stream, onChange) -> stop()
//   onChange(true) when nearby speech starts, onChange(false) after ~1.5 s without it.

const ABS_MIN_DB = -42;      // nearby normal talking is roughly -35..-20 dBFS; distant sound is quieter
const ABOVE_FLOOR_DB = 14;   // must stand clearly above the room's own noise
const WINDOW = 15;           // 15 x 100 ms = 1.5 s
const NEED_LOUD = 10;        // at least 1 s of it must be loud voice-band sound
const MIN_MODULATION_DB = 6; // syllable rise/fall in the voice band (a steady hum stays within a few dB)
const CALIBRATION_TICKS = 30; // ~3 s learning the quiet room

const median = (arr) => {
  const v = [...arr].sort((x, y) => x - y);
  return v.length ? v[Math.floor(v.length / 2)] : -60;
};

// Company hiring exams: also catches softer talking at the laptop. The defaults above stay for the other screens.
export const EXAM_VOICE = { absMinDb: -50, aboveFloorDb: 9, needLoud: 6, minSpeechShare: 0.3, bandLowHz: 120 };

export function startVoiceDetector(stream, onChange, opts = {}) {
  const { absMinDb = ABS_MIN_DB, aboveFloorDb = ABOVE_FLOOR_DB, needLoud = NEED_LOUD, minSpeechShare = 0.5, bandLowHz = 300 } = opts;
  const tracks = stream && stream.getAudioTracks ? stream.getAudioTracks() : [];
  const AudioCtx = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
  if (!tracks.length || !AudioCtx) return () => {};

  let ctx = null;
  let timer = null;
  let active = false;
  try {
    ctx = new AudioCtx();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const source = ctx.createMediaStreamSource(new MediaStream(tracks));
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.2;
    source.connect(analyser);

    const freq = new Float32Array(analyser.frequencyBinCount);
    const wave = new Float32Array(analyser.fftSize);
    const binHz = ctx.sampleRate / analyser.fftSize;
    const lo = Math.max(1, Math.floor(bandLowHz / binHz));
    const hi = Math.ceil(3400 / binHz);
    const calib = [];
    let floorDb = -60;
    const hist = [];
    let quietTicks = 0;

    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(wave);
      let sum = 0;
      for (let i = 0; i < wave.length; i++) sum += wave[i] * wave[i];
      const rmsDb = 20 * Math.log10(Math.sqrt(sum / wave.length) + 1e-9);

      analyser.getFloatFrequencyData(freq);
      let bandPow = 0;
      let allPow = 0;
      for (let i = 1; i < freq.length; i++) {
        const pw = Math.pow(10, freq[i] / 10);
        allPow += pw;
        if (i >= lo && i <= hi) bandPow += pw;
      }
      const bandDb = 10 * Math.log10(bandPow + 1e-12);
      const speechShare = allPow > 0 ? bandPow / allPow : 0;

      if (calib.length < CALIBRATION_TICKS) {
        calib.push(rmsDb);
        floorDb = median(calib);
        return;
      }
      // The floor follows the room slowly, only from quiet moments
      if (rmsDb < floorDb + 6) floorDb = floorDb * 0.97 + rmsDb * 0.03;

      const loud = rmsDb > absMinDb && rmsDb > floorDb + aboveFloorDb && speechShare > minSpeechShare;
      hist.push({ loud, bandDb });
      if (hist.length > WINDOW) hist.shift();

      const loudCount = hist.filter((h) => h.loud).length;
      const bands = hist.map((h) => h.bandDb);
      const modulation = bands.length ? Math.max(...bands) - Math.min(...bands) : 0;
      const speaking = hist.length === WINDOW && loudCount >= needLoud && modulation >= MIN_MODULATION_DB;

      if (speaking) quietTicks = 0; else quietTicks += 1;
      if (speaking && !active) { active = true; onChange(true); }
      else if (!speaking && quietTicks >= 15 && active) { active = false; onChange(false); }
    }, 100);
  } catch (e) {
    console.warn("Voice detection unavailable:", e);
  }

  return () => {
    if (timer) clearInterval(timer);
    if (active) onChange(false);
    try { if (ctx && ctx.state !== "closed") ctx.close(); } catch (e) { /* ignore */ }
  };
}
