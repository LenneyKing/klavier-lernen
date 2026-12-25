// Läuft im Audio-Thread des Browsers. Hier wird nichts berechnet, nur gesammelt und weitergereicht, damit kein Ton
// verloren geht, wenn die Seite kurz beschäftigt ist.

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

const BLOCK_SIZE = 512;

class CaptureProcessor extends AudioWorkletProcessor {
  private block = new Float32Array(BLOCK_SIZE);
  private filled = 0;

  process(inputs: Float32Array[][]): boolean {
    const channels = inputs[0];
    if (channels.length === 0) return true;
    // Manche Geräte liefern zwei Kanäle, von denen einer stumm ist.
    const samples = channels.find((channel) => channel.some((value) => value !== 0)) ?? channels[0];
    for (const sample of samples) {
      this.block[this.filled++] = sample;
      if (this.filled === BLOCK_SIZE) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(BLOCK_SIZE);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("capture", CaptureProcessor);
