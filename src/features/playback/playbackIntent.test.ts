import { createPlaybackSession } from './playbackSession';

it('lets only the latest command commit when the previous native transport finally settles', async () => {
  const session = createPlaybackSession();
  let settle!: () => void;
  const transport = new Promise<void>(resolve => { settle = resolve; });
  const old = session.beginPlaybackIntent();
  const oldStart = jest.fn().mockResolvedValue(undefined);
  const oldCommit = session.commitPlaybackIntent(old, transport, oldStart);
  const latest = session.beginPlaybackIntent();
  const latestStart = jest.fn().mockResolvedValue(undefined);
  const latestCommit = session.commitPlaybackIntent(latest, transport, latestStart);
  expect(old.signal.aborted).toBe(true);
  settle();
  await expect(oldCommit).resolves.toBe(false);
  await expect(latestCommit).resolves.toBe(true);
  expect(oldStart).not.toHaveBeenCalled();
  expect(latestStart).toHaveBeenCalledTimes(1);
});

it('keeps an explicitly paused preparation paused at handoff', async () => {
  const session = createPlaybackSession();
  const intent = session.beginPlaybackIntent();
  session.setPlayOnHandoff(false);
  const start = jest.fn(async () => { expect(intent.shouldPlay()).toBe(false); });
  await expect(session.commitPlaybackIntent(intent, undefined, start)).resolves.toBe(true);
  expect(intent.signal.aborted).toBe(false);
  expect(start).toHaveBeenCalledTimes(1);
});
