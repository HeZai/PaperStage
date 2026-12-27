import { PrintRun, type Job } from './printRun.ts';
const press = new PrintRun();
self.onmessage = async ({ data }: MessageEvent<Job | 'cancel'>) => {
  if (data === 'cancel') {
    press.cancel();
    return;
  }
  try {
    const result = await press.run(data);
    const transfer = [
      result.ground,
      ...result.pieces.flatMap(({ image, die: d }) => [
        image,
        d.position.buffer,
        d.normal.buffer,
        d.color.buffer,
        d.uv.buffer,
        d.index.buffer,
      ]),
    ];
    self.postMessage(result, { transfer: transfer as Transferable[] });
  } catch (error) {
    self.postMessage({ index: data.index, error: String(error) });
  }
};
