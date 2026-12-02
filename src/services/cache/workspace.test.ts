import type { DataFile } from '@/domain/schema';
import { makeAccount, makeFile } from '@/test/builders';
import { emptySnapshot } from '@/test/mockStore';
import { createMemoryStore } from './fileCache';
import { workspaceOn } from './workspace';

describe('workspace', () => {
  it('keeps the last synced data and the user’s name until cleared', async () => {
    const ws = workspaceOn(createMemoryStore());
    expect(await ws.loadSynced()).toBeUndefined();
    const state = { data: makeFile(), snapshot: emptySnapshot };
    await ws.saveSynced(state);
    await ws.saveUser({ name: 'Ada', email: 'ada@example.com' });
    expect(await ws.loadSynced()).toEqual(state);
    expect((await ws.loadUser())?.name).toBe('Ada');
    await ws.clear();
    expect(await ws.loadSynced()).toBeUndefined();
    expect(await ws.loadUser()).toBeUndefined();
  });

  it('upgrades data saved on the device by an older version, keeping pending changes', async () => {
    const kv = createMemoryStore();
    const current = makeFile({ accounts: [makeAccount({ id: 'a', name: 'Not uploaded yet' })] });
    const v4: Partial<DataFile> = { ...current, schemaVersion: 4 as DataFile['schemaVersion'] };
    delete v4.investments;
    await kv.put('synced', { data: v4 as DataFile, snapshot: emptySnapshot });
    await kv.put('pending', { data: v4 as DataFile, count: 1 });
    const ws = workspaceOn(kv);
    expect((await ws.loadSynced())?.data).toEqual(current);
    expect(await ws.loadPending()).toEqual({ data: current, count: 1 });
  });

  it('returns unreadable device data as stored rather than dropping it', async () => {
    const kv = createMemoryStore();
    const odd = { data: { schemaVersion: 4 } as unknown as DataFile, count: 2 };
    await kv.put('pending', odd);
    expect(await workspaceOn(kv).loadPending()).toEqual(odd);
  });
});
