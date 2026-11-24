const AUDIO_WAVEFORM_BAR_COUNT = 32;

export async function createAudioWaveform(file) {
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
  if (!file || typeof file.arrayBuffer !== "function" || !AudioContextConstructor) return [];

  let audioContext = null;
  try {
    audioContext = new AudioContextConstructor();
    const audioBuffer = await audioContext.decodeAudioData(await file.arrayBuffer());
    const channels = Array.from({ length: audioBuffer.numberOfChannels }, (_, index) => audioBuffer.getChannelData(index));
    return Array.from({ length: AUDIO_WAVEFORM_BAR_COUNT }, (_, index) => {
      const start = Math.floor((audioBuffer.length * index) / AUDIO_WAVEFORM_BAR_COUNT);
      const end = Math.max(start + 1, Math.floor((audioBuffer.length * (index + 1)) / AUDIO_WAVEFORM_BAR_COUNT));
      const sampleStep = Math.max(1, Math.floor((end - start) / 128));
      let peak = 0;
      channels.forEach((channel) => {
        for (let sampleIndex = start; sampleIndex < Math.min(end, channel.length); sampleIndex += sampleStep) {
          peak = Math.max(peak, Math.abs(channel[sampleIndex]));
        }
      });
      return Math.round(peak * 1000) / 1000;
    });
  } catch {
    return [];
  } finally {
    if (audioContext && audioContext.state !== "closed") {
      await audioContext.close().catch(() => {});
    }
  }
}
