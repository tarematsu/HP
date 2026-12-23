// Microphone tap for local chibi-asr: forwards mono
// Float32 frames to the panel, which batches them to
// 16kHz Int16 for the ASR worker. No processing here --
// the render thread stays cheap.
class FelisMic extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel?.length) {
      this.port.postMessage(channel.slice());
    }
    return true;
  }
}

registerProcessor('felis-mic', FelisMic);
