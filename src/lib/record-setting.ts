import { storedFlag } from '@/lib/stored-flag';

/**
 * Whether you want your runs recorded, to save a clip of them: off until you
 * turn it on, and remembered on this browser. Read as a run starts, so
 * changing it mid-run changes the next run, not this one.
 */
const recording = storedFlag('stimmt-christmas-record-runs', false);

export const isRecordingWanted = recording.get;
export const setRecordingWanted = recording.set;
export const useRecordingWanted = recording.use;
