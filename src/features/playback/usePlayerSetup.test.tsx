import React, { type ReactNode } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';

import settingsPlaybackReducer, { setEqualizerEnabled, setEqualizerGains } from '@/features/settings/playback/state';
import { usePlayerSetup } from './usePlayerSetup';

/* eslint-disable no-var -- hoisted for the jest.mock factory below */
var mockBackend = {
  setup: jest.fn(),
  setCommands: jest.fn(),
  setCrossfade: jest.fn(),
  setEqualizer: jest.fn(),
  setLoudness: jest.fn(),
  reconcileAfterResume: jest.fn(),
};
/* eslint-enable no-var */
jest.mock('@/features/player/activeBackend', () => ({ getBackend: () => mockBackend }));

const gainsSent = () => mockBackend.setEqualizer.mock.calls.at(-1)?.[0].map((band: { gainDb: number }) => band.gainDb);

/**
 * Off is something the engine hears, not only something the settings screen
 * shows (#307): it gets a flat curve, which it bypasses, while the stored
 * curve waits for the switch to come back on.
 */
describe('usePlayerSetup equalizer', () => {
  it('sends a flat curve while the equalizer is off, and the stored one when it is on', async () => {
    const store = configureStore({ reducer: { settingsPlayback: settingsPlaybackReducer } });
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
    const curve = [4, 0, 0, 0, 0, 0, 0, 0, 0, 2];

    await renderHook(() => usePlayerSetup(), { wrapper });
    await act(async () => { store.dispatch(setEqualizerGains(curve)); });
    expect(gainsSent()).toEqual(curve);

    await act(async () => { store.dispatch(setEqualizerEnabled(false)); });
    expect(gainsSent()).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    await act(async () => { store.dispatch(setEqualizerEnabled(true)); });
    expect(gainsSent()).toEqual(curve);
  });
});

/**
 * 6B — the engine keeps playing while JavaScript is suspended. Returning to
 * the foreground is the app's chance to realign with what the engine did
 * without events; the backend owns the reconciliation, the hook only says when.
 */
describe('usePlayerSetup foreground return', () => {
  it('asks the backend to reconcile once on background → active, not on leaving', async () => {
    mockBackend.reconcileAfterResume.mockClear();
    let handler: ((state: AppStateStatus) => void) | undefined;
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, fn) => {
      handler = fn as (state: AppStateStatus) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    (AppState as unknown as { currentState: string }).currentState = 'active';
    const store = configureStore({ reducer: { settingsPlayback: settingsPlaybackReducer } });
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;

    const { unmount } = await renderHook(() => usePlayerSetup(), { wrapper });
    await act(async () => { handler?.('background'); });
    expect(mockBackend.reconcileAfterResume).not.toHaveBeenCalled();
    await act(async () => { handler?.('active'); });
    expect(mockBackend.reconcileAfterResume).toHaveBeenCalledTimes(1);
    unmount();
    spy.mockRestore();
  });

  /**
   * The bridge continuation arrives as a closure the playback provider rebuilds
   * with every position sample. Keying the subscription on that identity would
   * pair a native add/remove per sample for the life of the session, and a
   * resume landing between remove and add would reach neither listener.
   */
  it('subscribes once while the callback identity changes, and calls the latest callback', async () => {
    const first = jest.fn();
    const second = jest.fn();
    let handler: ((state: AppStateStatus) => void) | undefined;
    let subscriptions = 0;
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, fn) => {
      subscriptions += 1;
      handler = fn as (state: AppStateStatus) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    (AppState as unknown as { currentState: string }).currentState = 'active';
    const store = configureStore({ reducer: { settingsPlayback: settingsPlaybackReducer } });
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;

    const { rerender, unmount } = await renderHook(
      ({ onActive }: { onActive?: () => void }) => usePlayerSetup(onActive),
      { wrapper, initialProps: { onActive: first } },
    );
    rerender({ onActive: () => second() });
    rerender({ onActive: () => second() });
    await act(async () => { handler?.('background'); });
    await act(async () => { handler?.('active'); });
    expect(subscriptions).toBe(1);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    unmount();
    spy.mockRestore();
  });
});
